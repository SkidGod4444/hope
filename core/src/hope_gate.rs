//! Hope's server gate: in a build that has Hope's server (main starts the core with HOPE_GATE=1),
//! nothing runs until the user's Hope account allows it. Signed out, or signed in with no plan:
//! nothing. The own-agent plan: the AI tools on their computer (Claude Code, Codex, any other codemax
//! runs), no API keys, no Hope's AI and no voice. Hope's AI with credits: everything. Hope's server out of reach: nothing,
//! until it's back.
//!
//! The core never talks to the server for this: it asks the app (`hope.access`, answered with
//! `hope.accessResult`), which holds the sign-in. A start by the user at this computer (a message,
//! the voice bar, dictation) asks with `use`, which may top up expired credits from the card first;
//! schedules and bots only look, and never cause a charge. The app also tells the core what it
//! last heard (a `hope.accessResult` with no `requestId`), at startup and when it changes.
//!
//! Without the server the gate is open and nothing here runs.
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering::SeqCst},
        Mutex,
    },
    time::{Duration, Instant},
};

use anyhow::anyhow;
use serde_json::{json, Value};
use tokio::sync::oneshot;

use crate::protocol::Out;

/// How long a start waits for the app: more than its worst case (a sign-in token, the server's
/// answer, then waiting out a top-up from the card).
const ASK_WAIT: Duration = Duration::from_secs(75);
/// The account's plan as last said ("hope_ai", "own_agent"), and the plans seen so far (`follow_plan`).
const PLAN: &str = "hope.plan";
const PLANS_SEEN: &str = "hope.plansSeen";
const OWN_AGENT_PLAN: &str = "own_agent";

/// Whether the account was last on the own-agent plan: an AI on this Mac unless picked otherwise.
pub fn on_own_agent_plan(app: &crate::app::App) -> bool {
    app.hope_gate.on() && app.db(|d| d.get_setting(PLAN)).ok().flatten().as_deref() == Some(OWN_AGENT_PLAN)
}

/// How long the app's last answer stands for schedules, bots and reading aloud. Older, they ask again.
const FRESH: Duration = Duration::from_secs(90);
/// How long it stands for the microphone to open at once: longer than the app's own look (every 5
/// minutes), so a hold to talk doesn't wait for the server; the recording becomes text only if the
/// answer the start asks for meanwhile allows it.
const FRESH_FOR_RECORDING: Duration = Duration::from_secs(360);
/// How long it stands for turning a recording into text, which follows a start that just asked.
const FRESH_FOR_LISTENING: Duration = Duration::from_secs(600);

/// What a start needs from the account.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Need {
    /// An AI tool on this computer: Claude Code, Codex, any other.
    OwnAgent,
    /// The user's own API key. Not on the own-agent plan (the user, 2026-12-26: AI tools only).
    OwnKey,
    /// Hope's AI (the `hope-ai` engine), paid from credits.
    HopeAi,
    /// Listening or reading aloud: Hope's voices.
    Voice,
}

impl Need {
    /// What a turn on `engine` needs.
    pub fn for_engine(engine: &str) -> Need {
        if engine == crate::api_agent::HOPE_ENGINE {
            Need::HopeAi
        } else if crate::api_agent::on_own_key(engine) {
            Need::OwnKey
        } else {
            Need::OwnAgent
        }
    }
}

/// Who started it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum How {
    /// The user, at this computer: asks with `use` (may top up expired credits first).
    Use,
    /// A schedule or a bot: looks only.
    Look,
}

/// Why a start was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    SignedOut,
    /// Signed in, and nothing the start needs is paid for (or the credits ran out).
    NoPlan,
    /// The own-agent plan, and this chat runs on Hope's AI.
    NeedsHopeAi,
    /// The own-agent plan, and this chat runs on an API key.
    NeedsAiTool,
    /// The own-agent plan, and voice comes with Hope's AI only.
    NoVoice,
    /// Credits ran out and the card was refused for more.
    CardFailed,
    /// Hope's server (or its sign-in) is out of reach.
    Unreachable,
}

impl Refusal {
    pub fn kind(self) -> &'static str {
        match self {
            Refusal::SignedOut => "signed-out",
            Refusal::NoPlan => "no-plan",
            Refusal::NeedsHopeAi => "needs-hope-ai",
            Refusal::NeedsAiTool => "needs-ai-tool",
            Refusal::NoVoice => "no-voice",
            Refusal::CardFailed => "card-failed",
            Refusal::Unreachable => "unreachable",
        }
    }

    pub fn sentence(self) -> &'static str {
        match self {
            Refusal::SignedOut => "Sign in to Hope in Settings › Account to use it.",
            Refusal::NoPlan => "Hope needs a plan or credits to do this. See Settings › Account.",
            Refusal::NeedsHopeAi => "This chat runs on Hope's AI, which needs credits. Add them in Settings › Account, or pick another AI in Settings › AI.",
            Refusal::NeedsAiTool => "Hope Basic runs on an AI tool on this computer, like Claude Code or Codex, not on an API key. Pick one in Settings › AI.",
            Refusal::NoVoice => "Talking to Hope comes with Hope Plus. Start it in Settings › Account.",
            Refusal::CardFailed => "Hope couldn't add credits: your card was refused. Update it in Settings › Account.",
            Refusal::Unreachable => "Hope can't reach its server, so it can't check your account. It works again once it reconnects.",
        }
    }
}

/// What the app last said about the account.
#[derive(Clone, Debug, PartialEq, Eq)]
enum Known {
    Access { own_agent: bool, hope_ai: bool, voice: bool, card_failed: bool },
    Refused(Refusal),
}

impl Known {
    fn from(p: &Value) -> Known {
        if let Some(a) = p.get("access").filter(|a| a.is_object()) {
            let flag = |k: &str| a.get(k).and_then(Value::as_bool).unwrap_or(false);
            return Known::Access {
                own_agent: flag("ownAgent"),
                hope_ai: flag("hopeAI"),
                voice: flag("voice"),
                card_failed: a.get("topUp").and_then(Value::as_str) == Some("card_failed"),
            };
        }
        // Anything but a plain "signed-out" is treated as out of reach: the gate stays shut either way.
        Known::Refused(if p.get("reason").and_then(Value::as_str) == Some("signed-out") { Refusal::SignedOut } else { Refusal::Unreachable })
    }

    fn allows(&self, need: Need) -> Result<(), Refusal> {
        let Known::Access { own_agent, hope_ai, voice, card_failed } = *self else {
            let Known::Refused(r) = self else { unreachable!() };
            return Err(*r);
        };
        let ok = match need {
            Need::OwnAgent => own_agent,
            Need::OwnKey => own_agent && hope_ai,
            Need::HopeAi => hope_ai,
            Need::Voice => voice,
        };
        if ok {
            Ok(())
        } else if card_failed {
            Err(Refusal::CardFailed)
        } else if own_agent && need == Need::HopeAi {
            Err(Refusal::NeedsHopeAi)
        } else if own_agent && need == Need::OwnKey {
            Err(Refusal::NeedsAiTool)
        } else if own_agent && need == Need::Voice {
            Err(Refusal::NoVoice)
        } else {
            Err(Refusal::NoPlan)
        }
    }
}

pub struct HopeGate {
    on: AtomicBool,
    out: Out,
    last: Mutex<Option<(Instant, Known)>>,
    waiting: Mutex<HashMap<String, oneshot::Sender<Known>>>,
    /// ASK_WAIT (a test of the app not answering sets less).
    ask_wait: Duration,
    /// Called when what the app says changes (voice's held refusal is lifted then).
    on_change: Mutex<Option<Box<dyn Fn() + Send + Sync>>>,
}

impl HopeGate {
    /// On when main started the core with HOPE_GATE=1: shut until the app answers.
    pub fn new(out: Out) -> Self {
        HopeGate {
            on: AtomicBool::new(std::env::var("HOPE_GATE").as_deref() == Ok("1")),
            out,
            last: Mutex::new(None),
            waiting: Mutex::new(HashMap::new()),
            ask_wait: ASK_WAIT,
            on_change: Mutex::new(None),
        }
    }

    pub fn on(&self) -> bool {
        self.on.load(SeqCst)
    }

    #[cfg(test)]
    pub fn switch_on(&self) {
        self.on.store(true, SeqCst);
    }

    pub fn when_changed(&self, f: impl Fn() + Send + Sync + 'static) {
        *self.on_change.lock().unwrap() = Some(Box::new(f));
    }

    /// May a start that needs `need` go ahead? Asks the app (the user's starts always; others when
    /// its last answer is old). No answer in time: refused.
    pub async fn check(&self, need: Need, how: How) -> Result<(), Refusal> {
        if !self.on() {
            return Ok(());
        }
        if how == How::Look
            && let Some(known) = self.fresh(FRESH)
        {
            return known.allows(need);
        }
        self.ask(how == How::Use).await.allows(need)
    }

    /// The voice bar, the hold keys and dictation: they record at once when the last answer allows
    /// voice, and ask with `use` meanwhile (a recording is only turned into text, by Hope's voice or
    /// this computer's, if that answer allows it too). Otherwise they wait for the answer.
    pub async fn check_recording(self: &std::sync::Arc<Self>, need: Need) -> Result<(), Refusal> {
        if !self.on() {
            return Ok(());
        }
        if self.fresh(FRESH_FOR_RECORDING).is_some_and(|k| k.allows(need).is_ok()) {
            let me = self.clone();
            tokio::spawn(async move {
                me.ask(true).await;
            });
            return Ok(());
        }
        self.ask(true).await.allows(need)
    }

    /// For code that can't wait (a recording becoming text): the app's last answer, if recent.
    pub fn allows_now(&self, need: Need) -> Result<(), Refusal> {
        if !self.on() {
            return Ok(());
        }
        self.fresh(FRESH_FOR_LISTENING).map_or(Err(Refusal::Unreachable), |k| k.allows(need))
    }

    /// Tells the app's windows a start was refused, so they can say why and offer the account page.
    pub fn tell(&self, r: Refusal, origin: &str, thread: Option<&str>) {
        self.out.event("hope.refused", json!({ "kind": r.kind(), "message": r.sentence(), "origin": origin, "threadId": thread }));
    }

    fn fresh(&self, max: Duration) -> Option<Known> {
        self.last.lock().unwrap().as_ref().filter(|(at, _)| at.elapsed() <= max).map(|(_, k)| k.clone())
    }

    fn remember(&self, known: Known) {
        let changed = {
            let mut last = self.last.lock().unwrap();
            let changed = last.as_ref().is_none_or(|(_, k)| *k != known);
            *last = Some((Instant::now(), known));
            changed
        };
        if changed {
            if let Some(f) = self.on_change.lock().unwrap().as_ref() {
                f();
            }
        }
    }

    async fn ask(&self, use_it: bool) -> Known {
        let id = crate::app::new_id();
        let (tx, rx) = oneshot::channel();
        self.waiting.lock().unwrap().insert(id.clone(), tx);
        self.out.event("hope.access", json!({ "requestId": id, "use": use_it }));
        let answer = tokio::time::timeout(self.ask_wait, rx).await;
        self.waiting.lock().unwrap().remove(&id);
        // No answer is not remembered: the next start asks again.
        answer.ok().and_then(Result::ok).unwrap_or(Known::Refused(Refusal::Unreachable))
    }

    /// `hope.accessResult` from the app: {"requestId"?, "access": {ownAgent, hopeAI, voice, topUp}}
    /// or {"requestId"?, "reason": "signed-out" | "unreachable"}. Without a requestId it's news (at
    /// startup, a sign-in, a plan started, the server lost or back).
    pub fn answer(&self, p: &Value) -> anyhow::Result<Value> {
        let known = Known::from(p);
        self.remember(known.clone());
        if let Some(id) = p.get("requestId").and_then(Value::as_str) {
            let tx = self.waiting.lock().unwrap().remove(id).ok_or_else(|| anyhow!("no such access request"))?;
            let _ = tx.send(known);
        }
        Ok(json!({ "ok": true }))
    }

    #[cfg(test)]
    pub fn for_test(out: Out, ask_wait: Duration) -> std::sync::Arc<Self> {
        let g = HopeGate { ask_wait, ..HopeGate::new(out) };
        g.switch_on();
        std::sync::Arc::new(g)
    }
}

/// What the account says its plan is (`access.selected`), kept for `App::ai`: the own-agent plan runs
/// on an AI on this Mac, everything else on Hope's.
///
/// The first time a plan is seen, what was picked before gives way to that plan's default: new
/// agents, the main agent and schedules (other chats and bots keep theirs). A pick made in Settings
/// after that stays.
pub async fn follow_plan(app: &std::sync::Arc<crate::app::App>, p: &Value) {
    let Some(access) = p.get("access").filter(|a| a.is_object()) else { return };
    let plan = access.get("selected").and_then(Value::as_str).unwrap_or("");
    let kept = |k: &str| app.db(|d| d.get_setting(k)).ok().flatten().unwrap_or_default();
    let seen = kept(PLANS_SEEN);
    let first = if plan.is_empty() { seen.is_empty() } else { !seen.split(',').any(|s| s == plan) };
    // (A plan that ended keeps its AI: it can't run anyway, and may be back.)
    if !first && (plan.is_empty() || kept(PLAN) == plan) {
        return;
    }
    if !plan.is_empty() && app.db(|d| d.set_setting(PLAN, plan)).is_err() {
        return;
    }
    if first {
        let name = if plan.is_empty() { "none" } else { plan };
        if app.db(|d| d.set_setting(PLANS_SEEN, format!("{seen},{name}").trim_start_matches(','))).is_err() {
            return;
        }
        let _ = app.set_pref("agent", "");
        let _ = app.db(|d| d.schedules_follow_settings());
    }
    app.main_to_ai().await;
    app.out.event("prefs.updated", json!({ "prefs": app.settings_json()["prefs"] }));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn access(own: bool, hope: bool, voice: bool, top_up: &str) -> Value {
        json!({ "access": { "ownAgent": own, "hopeAI": hope, "voice": voice, "selected": null, "topUp": top_up } })
    }

    /// Answers each `hope.access` the core asks with `reply`, counting asks with and without `use`.
    fn app_answers(g: std::sync::Arc<HopeGate>, mut rx: tokio::sync::mpsc::UnboundedReceiver<String>, reply: Value) -> std::sync::Arc<Mutex<(u32, u32)>> {
        let asked = std::sync::Arc::new(Mutex::new((0, 0)));
        let counts = asked.clone();
        tokio::spawn(async move {
            while let Some(line) = rx.recv().await {
                let m: Value = serde_json::from_str(&line).unwrap();
                if m["event"] == "hope.access" {
                    let mut c = counts.lock().unwrap();
                    if m["use"] == true { c.0 += 1 } else { c.1 += 1 }
                    let mut r = reply.clone();
                    r["requestId"] = m["requestId"].clone();
                    g.answer(&r).unwrap();
                }
            }
        });
        asked
    }

    #[test]
    fn what_each_plan_allows() {
        let none = Known::from(&access(false, false, false, "none"));
        let own = Known::from(&access(true, false, false, "none"));
        let hope = Known::from(&access(true, true, true, "none"));
        let card = Known::from(&access(false, false, false, "card_failed"));
        for need in [Need::OwnAgent, Need::HopeAi, Need::Voice] {
            assert_eq!(none.allows(need), Err(Refusal::NoPlan));
            assert_eq!(hope.allows(need), Ok(()));
            assert_eq!(card.allows(need), Err(Refusal::CardFailed));
        }
        assert_eq!(own.allows(Need::OwnAgent), Ok(()));
        assert_eq!(own.allows(Need::HopeAi), Err(Refusal::NeedsHopeAi));
        assert_eq!(own.allows(Need::Voice), Err(Refusal::NoVoice));
        assert_eq!(Known::from(&json!({ "reason": "signed-out" })).allows(Need::OwnAgent), Err(Refusal::SignedOut));
        assert_eq!(Known::from(&json!({ "reason": "unreachable" })).allows(Need::OwnAgent), Err(Refusal::Unreachable));
        assert_eq!(Known::from(&json!({ "reason": "something new" })).allows(Need::OwnAgent), Err(Refusal::Unreachable));
        assert_eq!(Known::from(&json!({})).allows(Need::OwnAgent), Err(Refusal::Unreachable));
        assert_eq!(Need::for_engine("hope-ai"), Need::HopeAi);
        assert_eq!(Need::for_engine("claude"), Need::OwnAgent);
    }

    #[tokio::test]
    async fn off_without_the_server() {
        let (out, _rx) = Out::capture();
        let g = HopeGate::new(out);
        assert!(!g.on());
        assert_eq!(g.check(Need::HopeAi, How::Use).await, Ok(()));
        assert_eq!(g.allows_now(Need::Voice), Ok(()));
    }

    #[tokio::test]
    async fn shut_until_the_app_answers() {
        let (out, _rx) = Out::capture();
        let g = HopeGate::for_test(out, Duration::from_millis(200));
        // Nothing heard yet: a schedule asks, nobody answers, refused.
        assert_eq!(g.check(Need::OwnAgent, How::Look).await, Err(Refusal::Unreachable));
        assert_eq!(g.allows_now(Need::Voice), Err(Refusal::Unreachable));
        // The app's news at startup opens it for what the plan allows.
        g.answer(&access(true, false, false, "none")).unwrap();
        assert_eq!(g.check(Need::OwnAgent, How::Look).await, Ok(()));
        assert_eq!(g.check(Need::HopeAi, How::Look).await, Err(Refusal::NeedsHopeAi));
        assert_eq!(g.allows_now(Need::Voice), Err(Refusal::NoVoice));
        // Losing the server shuts it again.
        g.answer(&json!({ "reason": "unreachable" })).unwrap();
        assert_eq!(g.check(Need::OwnAgent, How::Look).await, Err(Refusal::Unreachable));
    }

    #[tokio::test]
    async fn only_the_users_starts_ask_with_use() {
        let (out, rx) = Out::capture();
        let g = HopeGate::for_test(out, Duration::from_secs(5));
        let asked = app_answers(g.clone(), rx, access(true, true, true, "none"));
        // The user's starts each ask, with use.
        assert_eq!(g.check(Need::HopeAi, How::Use).await, Ok(()));
        assert_eq!(g.check(Need::OwnAgent, How::Use).await, Ok(()));
        assert_eq!(*asked.lock().unwrap(), (2, 0));
        // Schedules and bots look at the fresh answer, and never use.
        assert_eq!(g.check(Need::HopeAi, How::Look).await, Ok(()));
        assert_eq!(*asked.lock().unwrap(), (2, 0));
        // Once it's old, they ask again, still without use.
        *g.last.lock().unwrap() = None;
        assert_eq!(g.check(Need::OwnAgent, How::Look).await, Ok(()));
        assert_eq!(*asked.lock().unwrap(), (2, 1));
    }

    #[tokio::test]
    async fn recording_starts_at_once_when_voice_is_allowed_and_asks_meanwhile() {
        let (out, rx) = Out::capture();
        let g = HopeGate::for_test(out, Duration::from_secs(5));
        // The server now says no voice (the credits ran out), but the last word allowed it.
        let asked = app_answers(g.clone(), rx, access(true, false, false, "none"));
        g.answer(&access(true, true, true, "none")).unwrap();
        // Four minutes old (the app looks every five): still at once.
        *g.last.lock().unwrap() = Some((Instant::now() - Duration::from_secs(240), Known::from(&access(true, true, true, "none"))));
        assert_eq!(g.check_recording(Need::Voice).await, Ok(()), "starts at once");
        for _ in 0..50 {
            if asked.lock().unwrap().0 == 1 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        assert_eq!(*asked.lock().unwrap(), (1, 0), "asked with use meanwhile");
        // The recording isn't turned into text, and the next start waits for the answer.
        assert_eq!(g.allows_now(Need::Voice), Err(Refusal::NoVoice));
        assert_eq!(g.check_recording(Need::Voice).await, Err(Refusal::NoVoice));
        assert_eq!(*asked.lock().unwrap(), (2, 0));
    }

    #[tokio::test]
    async fn a_change_lifts_voices_held_refusal() {
        let (out, _rx) = Out::capture();
        let g = HopeGate::for_test(out, Duration::from_millis(200));
        let lifted = std::sync::Arc::new(Mutex::new(0));
        let l = lifted.clone();
        g.when_changed(move || *l.lock().unwrap() += 1);
        g.answer(&access(true, false, false, "none")).unwrap();
        g.answer(&access(true, false, false, "none")).unwrap();
        assert_eq!(*lifted.lock().unwrap(), 1, "the same news twice is one change");
        g.answer(&access(true, true, true, "none")).unwrap();
        assert_eq!(*lifted.lock().unwrap(), 2, "credits arrived");
    }

    #[tokio::test]
    async fn an_answer_for_nobody_is_an_error_but_still_news() {
        let (out, _rx) = Out::capture();
        let g = HopeGate::for_test(out, Duration::from_millis(200));
        let mut late = access(true, true, true, "none");
        late["requestId"] = json!("gone");
        assert!(g.answer(&late).is_err());
        assert_eq!(g.allows_now(Need::HopeAi), Ok(()));
    }
}

/// The gate through the core's own methods, with a stand-in for the app answering `hope.access`.
#[cfg(test)]
mod through_the_core {
    use std::sync::Arc;

    use serde_json::{json, Value};
    use tokio::sync::mpsc;

    use super::*;
    use crate::{agent, app::App};

    struct Rig {
        app: Arc<App>,
        /// What the stand-in app answers; None: it doesn't answer.
        reply: Arc<Mutex<Option<Value>>>,
        /// `hope.access` asks: (with use, without).
        asked: Arc<Mutex<(u32, u32)>>,
        seen: mpsc::UnboundedReceiver<Value>,
        /// Events read while waiting for a reply.
        kept: Vec<Value>,
        next: u64,
    }

    impl Rig {
        fn new() -> Rig {
            let dir = std::env::temp_dir().join(format!("hope-gate-{}", crate::app::new_id()));
            std::fs::create_dir_all(&dir).unwrap();
            let store = crate::store::Store::open(&dir.join("t.db")).unwrap();
            let (out, mut rx) = Out::capture();
            let mut app = App::new(out.clone(), store, dir);
            app.hope_gate = HopeGate::for_test(out, Duration::from_millis(400));
            let app = Arc::new(app);
            let reply: Arc<Mutex<Option<Value>>> = Arc::new(Mutex::new(None));
            let asked = Arc::new(Mutex::new((0, 0)));
            let (tx, seen) = mpsc::unbounded_channel();
            let (a, r, c) = (app.clone(), reply.clone(), asked.clone());
            tokio::spawn(async move {
                while let Some(line) = rx.recv().await {
                    let m: Value = serde_json::from_str(&line).unwrap();
                    if m["event"] != "hope.access" {
                        let _ = tx.send(m);
                        continue;
                    }
                    {
                        let mut n = c.lock().unwrap();
                        if m["use"] == true { n.0 += 1 } else { n.1 += 1 }
                    }
                    let Some(mut params) = r.lock().unwrap().clone() else { continue };
                    params["requestId"] = m["requestId"].clone();
                    let line = json!({ "id": 0, "method": "hope.accessResult", "params": params }).to_string();
                    tokio::spawn(crate::protocol::dispatch(a.clone(), line));
                }
            });
            Rig { app, reply, asked, seen, kept: Vec::new(), next: 100 }
        }

        fn plan(&self, own: bool, hope: bool) {
            *self.reply.lock().unwrap() = Some(json!({ "access": { "ownAgent": own, "hopeAI": hope, "voice": hope, "topUp": "none" } }));
        }

        async fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
            self.next += 1;
            let id = self.next;
            crate::protocol::dispatch(self.app.clone(), json!({ "id": id, "method": method, "params": params }).to_string()).await;
            loop {
                let m = tokio::time::timeout(Duration::from_secs(5), self.seen.recv()).await.expect("a reply").unwrap();
                if m.get("id") == Some(&json!(id)) {
                    return match m.get("error") {
                        Some(e) => Err(e.as_str().unwrap_or("").to_string()),
                        None => Ok(m["result"].clone()),
                    };
                }
                self.kept.push(m);
            }
        }

        /// The `hope.refused` events since the last look.
        fn refused(&mut self) -> Vec<(String, String)> {
            let mut out = Vec::new();
            while let Ok(m) = self.seen.try_recv() {
                self.kept.push(m);
            }
            for m in std::mem::take(&mut self.kept) {
                if m["event"] == "hope.refused" {
                    out.push((m["kind"].as_str().unwrap().to_string(), m["origin"].as_str().unwrap().to_string()));
                }
            }
            out
        }

        fn said(&self, chat: &str) -> usize {
            self.app.db(|d| d.messages(chat)).unwrap().iter().filter(|m| m.role == "user").count()
        }
    }

    #[tokio::test]
    async fn nothing_runs_before_the_app_answers() {
        let mut r = Rig::new();
        let chat = r.app.create_thread(agent::ECHO, "t", None).unwrap();
        let e = r.call("threads.send", json!({ "id": chat.id, "text": "hello" })).await.unwrap_err();
        assert_eq!(e, Refusal::Unreachable.sentence());
        assert_eq!(r.said(&chat.id), 0, "the message isn't saved");
        assert!(!r.app.busy.lock().unwrap().contains(&chat.id), "and the chat isn't left working");
        assert_eq!(r.refused(), vec![("unreachable".to_string(), "user".to_string())]);
        assert_eq!(*r.asked.lock().unwrap(), (1, 0));
    }

    #[tokio::test]
    async fn signed_out_nothing_runs() {
        let mut r = Rig::new();
        *r.reply.lock().unwrap() = Some(json!({ "reason": "signed-out" }));
        let chat = r.app.create_thread(agent::ECHO, "t", None).unwrap();
        let e = r.call("threads.send", json!({ "id": chat.id, "text": "hello" })).await.unwrap_err();
        assert_eq!(e, Refusal::SignedOut.sentence());
        let e = r.call("voice.start", json!({ "source": "button" })).await.unwrap_err();
        assert_eq!(e, Refusal::SignedOut.sentence());
    }

    #[tokio::test]
    async fn the_own_agent_plan_runs_own_agents_only_and_has_no_voice() {
        let mut r = Rig::new();
        r.plan(true, false);
        let mine = r.app.create_thread(agent::ECHO, "t", None).unwrap();
        r.call("threads.send", json!({ "id": mine.id, "text": "hello" })).await.unwrap();
        assert_eq!(r.said(&mine.id), 1);
        let hopes = r.app.create_thread(crate::api_agent::HOPE_ENGINE, "t", None).unwrap();
        let e = r.call("threads.send", json!({ "id": hopes.id, "text": "hello" })).await.unwrap_err();
        assert_eq!(e, Refusal::NeedsHopeAi.sentence());
        assert_eq!(r.said(&hopes.id), 0);
        for (method, params) in [("voice.start", json!({ "source": "chord" })), ("voice.say", json!({ "text": "Hi" })), ("voice.streamOpen", json!({}))] {
            assert_eq!(r.call(method, params).await.unwrap_err(), Refusal::NoVoice.sentence(), "{method}");
        }
        let kinds: Vec<String> = r.refused().into_iter().map(|(k, _)| k).collect();
        assert_eq!(kinds, ["needs-hope-ai", "no-voice", "no-voice", "no-voice"]);
        // A recording that got through is turned back too.
        let (text, note) = crate::voice::transcribe(&r.app, &vec![0.3; 16_000], 16_000, crate::sarvam::Words::AsSaid).unwrap();
        assert_eq!((text.as_str(), note), ("", Some(Refusal::NoVoice.sentence())));
    }

    /// The user, 2026-12-26: on the own-agent plan, only the AI tools on this Mac, any of them.
    #[tokio::test]
    async fn the_own_agent_plan_runs_any_ai_tool_here_but_no_api_key() {
        let mut r = Rig::new();
        r.plan(true, false);
        for tool in ["claude", "codex", "cursor", "opencode", "grok", "antigravity", "a-tool-added-later"] {
            assert_eq!(r.app.hope_gate.check(Need::for_engine(tool), How::Use).await, Ok(()), "{tool}");
        }
        for key in ["anthropic-api", "openai-api"] {
            let chat = r.app.create_thread(key, "t", None).unwrap();
            let e = r.call("threads.send", json!({ "id": chat.id, "text": "hello" })).await.unwrap_err();
            assert_eq!(e, "Hope Basic runs on an AI tool on this computer, like Claude Code or Codex, not on an API key. Pick one in Settings › AI.", "{key}");
            assert_eq!(r.said(&chat.id), 0);
        }
        assert_eq!(r.refused().into_iter().map(|(k, _)| k).collect::<Vec<_>>(), ["needs-ai-tool", "needs-ai-tool"]);
        // With Hope Plus a key saved earlier still runs.
        r.plan(true, true);
        assert_eq!(r.app.hope_gate.check(Need::for_engine("anthropic-api"), How::Use).await, Ok(()));
    }

    #[tokio::test]
    async fn a_saved_api_key_is_never_the_ai_the_own_agent_plan_falls_to() {
        let mut r = Rig::new();
        *r.reply.lock().unwrap() = Some(news(Some("own_agent")));
        r.call("hope.accessResult", news(Some("own_agent"))).await.unwrap();
        let here = |claude: bool, grok: bool| json!({ "agents": [{ "id": "claude", "installed": claude }, { "id": "anthropic-api", "installed": true }, { "id": "grok", "installed": grok }] });
        r.app.agents_here(&here(false, true)).await;
        assert_eq!(r.app.ai(), "grok");
        r.app.agents_here(&here(false, false)).await;
        assert_eq!(r.app.ai(), "grok", "nothing else here: not the key");
    }

    #[tokio::test]
    async fn a_refused_handoff_leaves_no_chat_and_never_uses() {
        let mut r = Rig::new();
        r.plan(true, false);
        r.call("bots.save", json!({ "name": "Ops", "role": "Runs commands", "engine": crate::api_agent::HOPE_ENGINE })).await.unwrap();
        r.app.set_mode("run-command", "always").unwrap();
        let chat = r.app.create_thread(agent::ECHO, "t", None).unwrap();
        r.call("threads.send", json!({ "id": chat.id, "text": "ask Ops run echo hi" })).await.unwrap();
        let asked = |r: &Rig| r.app.db(|d| d.messages(&chat.id)).unwrap().iter().any(|m| m.role == "tool" && m.meta["output"].as_str().unwrap_or("").contains("Ops couldn't start"));
        for _ in 0..200 {
            if asked(&r) {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert!(asked(&r), "the handoff says why it didn't start");
        let bots_chats = r.app.db(|d| d.list_threads()).unwrap().into_iter().filter(|t| crate::team::is_bot(&t.agent)).count();
        assert_eq!(bots_chats, 0, "no chat for the bot");
        assert_eq!(*r.asked.lock().unwrap(), (1, 0), "only the user's own message asked with use");
        assert!(r.refused().contains(&("needs-hope-ai".to_string(), "bot".to_string())));
    }

    #[tokio::test]
    async fn everything_starts_on_hopes_ai_until_another_is_picked_in_settings() {
        use crate::api_agent::HOPE_ENGINE;
        // No plan and nobody signed in: still Hope's AI (asking it then says what's missing).
        let mut r = Rig::new();
        r.plan(false, false);
        r.call("hope.accessResult", news(None)).await.unwrap();
        assert_eq!(r.call("threads.create", json!({})).await.unwrap()["agent"], HOPE_ENGINE);
        assert_eq!(r.call("threads.main", json!({})).await.unwrap()["agent"], HOPE_ENGINE);
        // A schedule that names no AI runs on the one in Settings when its time comes.
        let s = r.call("schedules.add", json!({ "prompt": "Sum up my day", "every": "daily" })).await.unwrap();
        assert_eq!(s["agent"], "");
        r.call("hope.accessResult", news(Some("hope_ai"))).await.unwrap();
        r.call("prefs.set", json!({ "key": "agent", "value": agent::ECHO })).await.unwrap();
        let ran = r.call("schedules.run", json!({ "id": s["id"] })).await.unwrap();
        let chat = r.app.db(|d| d.get_thread(ran["threadId"].as_str().unwrap())).unwrap();
        assert_eq!(chat.agent, agent::ECHO);
        assert_eq!(r.call("threads.create", json!({})).await.unwrap()["agent"], agent::ECHO);
    }

    /// What the server says of each plan (hope-server, /billing/access).
    fn news(selected: Option<&str>) -> Value {
        let plus = selected == Some("hope_ai");
        json!({ "access": { "ownAgent": selected.is_some(), "hopeAI": plus, "voice": plus, "selected": selected, "topUp": "none" } })
    }

    #[tokio::test]
    async fn picks_from_before_move_to_hopes_ai_once() {
        use crate::api_agent::HOPE_ENGINE;
        for plan in [Some("hope_ai"), None] {
            let mut r = Rig::new();
            r.app.set_pref("agent", "claude").unwrap();
            let main = r.call("threads.main", json!({})).await.unwrap()["id"].as_str().unwrap().to_string();
            r.app.add_message(&main, "user", "what did I miss?", json!({})).unwrap();
            let work = r.app.create_thread("claude", "Work", None).unwrap().id;
            let bot = r.call("bots.save", json!({ "name": "Ops", "role": "Runs commands", "engine": "claude" })).await.unwrap()["id"].as_str().unwrap().to_string();
            for agent in ["claude", bot.as_str()] {
                r.call("schedules.add", json!({ "prompt": "Sum up my day", "every": "daily", "agent": agent })).await.unwrap();
            }
            let agent_of = |r: &Rig, id: &str| r.app.db(|d| d.get_thread(id)).unwrap().agent;

            r.call("hope.accessResult", news(plan)).await.unwrap();
            assert_eq!(r.app.ai(), HOPE_ENGINE, "{plan:?}");
            assert_eq!(r.call("settings.get", json!({})).await.unwrap()["prefs"]["agent"], HOPE_ENGINE, "the pages hear which it is");
            assert_eq!(agent_of(&r, &main), HOPE_ENGINE);
            let said = r.app.db(|d| d.messages(&main)).unwrap();
            assert_eq!(said.first().unwrap().text, "what did I miss?", "what was said stays");
            assert_eq!(said.last().unwrap().text, "Started fresh on Hope's AI");
            assert_eq!(agent_of(&r, &work), "claude", "another chat keeps the AI its conversation is with");
            let schedules = r.app.db(|d| d.schedules(None)).unwrap().into_iter().map(|s| s.agent).collect::<Vec<_>>();
            assert_eq!(schedules, ["".to_string(), bot], "a schedule follows Settings, a bot's stays the bot's");

            // Picked in Settings afterwards: it stays, whatever the account says again.
            r.call("prefs.set", json!({ "key": "agent", "value": "claude" })).await.unwrap();
            r.call("hope.accessResult", news(plan)).await.unwrap();
            r.call("hope.accessResult", news(None)).await.unwrap();
            assert_eq!(r.app.ai(), "claude");
        }
    }

    #[tokio::test]
    async fn on_the_own_agent_plan_the_ai_is_one_on_this_mac_and_theres_no_voice() {
        use crate::api_agent::HOPE_ENGINE;
        let mut r = Rig::new();
        let main = r.call("threads.main", json!({})).await.unwrap();
        assert_eq!(main["agent"], HOPE_ENGINE, "no plan yet");
        *r.reply.lock().unwrap() = Some(news(Some("own_agent")));
        r.call("hope.accessResult", news(Some("own_agent"))).await.unwrap();
        assert_eq!(r.app.ai(), "claude");
        assert_eq!(r.call("threads.main", json!({})).await.unwrap()["agent"], "claude");
        assert_eq!(r.call("settings.get", json!({})).await.unwrap()["prefs"]["agent"], "claude");
        // Claude Code isn't on this Mac and Codex is: that one. An AI that's there stays the one.
        r.app.agents_here(&json!({ "agents": [{ "id": "claude", "installed": false }, { "id": "codex", "installed": true }, { "id": HOPE_ENGINE, "installed": true }, { "id": "echo", "installed": true }] })).await;
        assert_eq!(r.app.ai(), "codex");
        assert_eq!(r.call("threads.main", json!({})).await.unwrap()["agent"], "codex");
        r.app.agents_here(&json!({ "agents": [{ "id": "claude", "installed": true }, { "id": "codex", "installed": true }] })).await;
        assert_eq!(r.app.ai(), "codex");
        r.app.agents_here(&json!({ "agents": [], "problem": "it took too long" })).await;
        assert_eq!(r.app.ai(), "codex", "a failed look changes nothing");
        assert_eq!(r.app.hope_gate.check(Need::Voice, How::Use).await, Err(Refusal::NoVoice));

        // Hope Plus started later: Hope's AI.
        r.call("hope.accessResult", news(Some("hope_ai"))).await.unwrap();
        assert_eq!(r.app.ai(), HOPE_ENGINE);
        assert_eq!(r.call("threads.main", json!({})).await.unwrap()["agent"], HOPE_ENGINE);
        // With both, and the credits out for a while: this Mac's again, then back. A pick stays.
        r.call("hope.accessResult", news(Some("own_agent"))).await.unwrap();
        assert_eq!(r.app.ai(), "codex");
        r.call("hope.accessResult", news(Some("hope_ai"))).await.unwrap();
        assert_eq!(r.app.ai(), HOPE_ENGINE);
        r.call("prefs.set", json!({ "key": "agent", "value": "claude" })).await.unwrap();
        r.call("hope.accessResult", news(Some("own_agent"))).await.unwrap();
        r.call("hope.accessResult", news(Some("hope_ai"))).await.unwrap();
        assert_eq!(r.app.ai(), "claude");
    }

    #[tokio::test]
    async fn signed_out_or_out_of_reach_changes_nothing() {
        let mut r = Rig::new();
        r.app.set_pref("agent", "codex").unwrap();
        for reason in ["signed-out", "unreachable"] {
            r.call("hope.accessResult", json!({ "reason": reason })).await.unwrap();
        }
        assert_eq!(r.app.ai(), "codex");
        assert_eq!(r.app.hope_gate.check(Need::Voice, How::Look).await, Err(Refusal::Unreachable));
    }

    #[tokio::test]
    async fn a_schedule_and_a_fix_can_be_edited() {
        let mut r = Rig::new();
        let s = r.call("schedules.add", json!({ "prompt": "Sum up my day", "every": "daily", "at": 540 })).await.unwrap();
        let id = s["id"].clone();
        r.call("schedules.set", json!({ "id": id, "enabled": false })).await.unwrap();
        let e = r.call("schedules.edit", json!({ "id": id, "prompt": "Sum up my week", "every": "weekly", "at": 1020, "weekday": 5 })).await.unwrap();
        assert_eq!((e["id"].clone(), e["title"].as_str(), e["prompt"].as_str()), (id.clone(), Some("Sum up my week"), Some("Sum up my week")));
        assert_eq!((e["every"].as_str(), e["at"].as_i64(), e["weekday"].as_i64()), (Some("weekly"), Some(1020), Some(5)));
        assert_eq!(e["enabled"], false, "switched off stays off");
        assert_eq!(e["createdAt"], s["createdAt"]);
        assert!(e["nextRun"].as_i64() > Some(crate::store::now_ms()) && e["nextRun"] != s["nextRun"], "its next time is worked out again");
        // The same rules as a new one, and a refusal changes nothing.
        for (bad, why) in [(json!({ "id": id, "prompt": " ", "every": "daily" }), "Write what"), (json!({ "id": id, "prompt": "x", "every": "yearly" }), "must be one of"), (json!({ "id": id, "prompt": "x", "every": "daily", "at": 1440 }), "bad time")] {
            assert!(r.call("schedules.edit", bad).await.unwrap_err().contains(why), "{why}");
        }
        let all = r.call("schedules.list", json!({})).await.unwrap();
        assert_eq!(all, json!([e]));
        assert!(r.call("schedules.edit", json!({ "id": 999, "prompt": "x", "every": "daily" })).await.is_err());

        let f = r.call("fixes.add", json!({ "fix": "Use npm", "failure": "ran yarn" })).await.unwrap();
        r.call("fixes.edit", json!({ "id": f["id"], "fix": "  Use bun, never npm " })).await.unwrap();
        let now = r.call("fixes.list", json!({})).await.unwrap()[0].clone();
        assert_eq!((now["fix"].as_str(), now["failure"].as_str(), now["enabled"].as_bool()), (Some("Use bun, never npm"), Some("ran yarn"), Some(true)));
        assert!(r.call("fixes.edit", json!({ "id": f["id"], "fix": "" })).await.unwrap_err().contains("Write the fix first"));
        assert!(r.call("fixes.edit", json!({ "id": f["id"], "fix": "x".repeat(501) })).await.unwrap_err().contains("under 500"));
        assert!(r.call("fixes.edit", json!({ "id": 999, "fix": "x" })).await.is_err());
    }

    #[tokio::test]
    async fn without_hope_server_a_pick_stays_as_it_is() {
        let mut r = Rig::new();
        r.app.hope_gate.on.store(false, SeqCst);
        assert_eq!(r.app.ai(), "claude");
        r.call("prefs.set", json!({ "key": "agent", "value": "codex" })).await.unwrap();
        assert_eq!(r.app.ai(), "codex");
    }

    #[tokio::test]
    async fn a_refused_schedule_leaves_no_chat_and_never_uses() {
        let mut r = Rig::new();
        let s = r.call("schedules.add", json!({ "prompt": "Sum up my day", "every": "daily", "agent": crate::api_agent::HOPE_ENGINE })).await.unwrap();
        let chats = r.app.db(|d| d.list_threads()).unwrap().len();
        r.plan(true, false);
        let e = r.call("schedules.run", json!({ "id": s["id"] })).await.unwrap_err();
        assert_eq!(e, Refusal::NeedsHopeAi.sentence());
        assert_eq!(r.app.db(|d| d.list_threads()).unwrap().len(), chats, "no empty chat");
        assert_eq!(r.refused(), vec![("needs-hope-ai".to_string(), "schedule".to_string())]);
        // With credits it runs, and schedules only ever looked.
        r.plan(true, true);
        *r.app.hope_gate.last.lock().unwrap() = None;
        let s2 = r.call("schedules.add", json!({ "prompt": "Sum up my day", "every": "daily", "agent": agent::ECHO })).await.unwrap();
        r.call("schedules.run", json!({ "id": s2["id"] })).await.unwrap();
        assert_eq!(r.asked.lock().unwrap().0, 0, "no top-up from a schedule");
    }
}

