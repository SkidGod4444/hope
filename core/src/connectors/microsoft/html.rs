//! HTML from outside as plain text (a OneNote page, a task's notes).

/// A page as text, and how many pictures and files it holds (Hope doesn't read those).
#[derive(Debug, Default, PartialEq)]
pub struct Page {
    pub text: String,
    pub extras: usize,
}

/// The page's text, one line per paragraph. Tags go first and what's left is decoded once, so text
/// that only looks like a tag ("&lt;b&gt;") stays text and nothing is ever decoded into one.
///
/// One pass, whatever the page holds: a closing mark that isn't found once is never looked for again,
/// so a page made to be slow can't be.
pub fn read(html: &str) -> Page {
    // The same length, so places in one are places in the other.
    let lower = html.to_ascii_lowercase();
    let mut out = Lines::default();
    let mut missing: Vec<&'static str> = Vec::new();
    let mut quotes = true;
    let mut i = 0;
    while let Some(at) = html[i..].find('<').map(|n| i + n) {
        out.text(&html[i..at]);
        let rest = &lower[at..];
        // Where `mark` ends, from here.
        let mut after = |mark: &'static str| {
            if missing.contains(&mark) {
                return None;
            }
            let found = rest.find(mark).map(|n| at + n + mark.len());
            if found.is_none() {
                missing.push(mark);
            }
            found
        };
        if rest.starts_with("<!--") {
            match after("-->") {
                Some(end) => i = end,
                None => {
                    out.text("<");
                    i = at + 1;
                }
            }
            continue;
        }
        let tag = rest[1..].starts_with(|c: char| c.is_ascii_alphabetic() || matches!(c, '/' | '!' | '?'));
        if !tag {
            out.text("<");
            i = at + 1;
            continue;
        }
        let Some(plain) = after(">") else {
            i = at;
            break; // nothing after this is a tag
        };
        // A ">" inside a quoted value isn't the tag's end.
        let mut end = plain;
        if quotes {
            match tag_end(rest) {
                Some(n) => end = at + n,
                None => quotes = false,
            }
        }
        let closing = rest[1..].starts_with('/');
        let name = rest[if closing { 2 } else { 1 }..].split(|c: char| !c.is_ascii_alphanumeric()).next().unwrap_or("");
        i = end;
        let whole = match name {
            "head" => Some("</head>"),
            "title" => Some("</title>"),
            "style" => Some("</style>"),
            "script" => Some("</script>"),
            _ => None,
        };
        if let Some(past) = whole.filter(|_| !closing).and_then(after) {
            i = past;
            continue;
        }
        out.tag(name, closing);
    }
    out.text(&html[i..]);
    out.done()
}

/// Where a tag ends (after its ">"), reading past quoted values; None when a quote never closes.
fn tag_end(tag: &str) -> Option<usize> {
    let mut open: Option<u8> = None;
    for (n, b) in tag.bytes().enumerate() {
        match (open, b) {
            (Some(q), _) if q == b => open = None,
            (Some(_), _) => {}
            (None, b'"' | b'\'') => open = Some(b),
            (None, b'>') => return Some(n + 1),
            _ => {}
        }
    }
    None
}

/// The text so far, a line at a time.
#[derive(Default)]
struct Lines {
    lines: Vec<String>,
    line: String,
    /// White space since the last word: one space, if another word comes on this line.
    gap: bool,
    /// In a table's row: how many cells so far.
    row: Option<usize>,
    extras: usize,
}

const BULLET: &str = "- ";

impl Lines {
    fn text(&mut self, raw: &str) {
        for c in decode(raw).chars() {
            if c.is_ascii_whitespace() {
                self.gap = true;
            } else if !c.is_control() {
                if std::mem::take(&mut self.gap) && !self.line.is_empty() && !self.line.ends_with(' ') {
                    self.line.push(' ');
                }
                self.line.push(c);
            }
        }
    }

    /// Ends the line, if it holds anything (a no-break space alone is an empty line).
    fn end(&mut self) {
        self.gap = false;
        if !self.line.is_empty() && self.line != BULLET {
            self.lines.push(std::mem::take(&mut self.line).replace('\u{a0}', " ").trim_end().to_string());
        }
    }

    fn tag(&mut self, name: &str, closing: bool) {
        match name {
            "tr" => {
                self.row = None;
                self.end();
                self.row = (!closing).then_some(0);
            }
            "td" | "th" if !closing => {
                if let Some(cells) = self.row.as_mut() {
                    *cells += 1;
                    if *cells > 1 {
                        self.gap = false;
                        self.line.push_str(" | ");
                    }
                }
            }
            "li" => {
                self.end();
                self.line.clear();
                if !closing {
                    self.line.push_str(BULLET);
                }
            }
            "img" | "object" if !closing => self.extras += 1,
            // A cell's paragraphs stay on its row's line.
            "p" | "div" | "br" if self.row.is_some() => self.gap = true,
            "p" | "div" | "br" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "ul" | "ol" | "table" | "pre" | "blockquote" | "hr" | "body" => self.end(),
            _ => {}
        }
    }

    fn done(mut self) -> Page {
        self.end();
        Page { text: self.lines.join("\n").trim().to_string(), extras: self.extras }
    }
}

/// HTML's character references, each once: the numbered ones, and the named ones OneNote and Outlook
/// write. Any other stays as it is.
fn decode(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut rest = raw;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let name = rest.char_indices().take(12).find(|(_, c)| *c == ';').map(|(n, _)| &rest[1..n]);
        let number = name.and_then(|n| n.strip_prefix('#')).map(|n| match n.strip_prefix(['x', 'X']) {
            Some(hex) => u32::from_str_radix(hex, 16),
            None => n.parse(),
        });
        let c = match (name, number) {
            // A number that is no character (half an emoji) is nothing.
            (_, Some(Ok(n))) => Some(char::from_u32(n).map(String::from).unwrap_or_default()),
            (Some(n), _) => named(n).map(String::from),
            _ => None,
        };
        match (c, name) {
            (Some(c), Some(n)) => {
                out.push_str(&c);
                rest = &rest[n.len() + 2..];
            }
            _ => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

fn named(n: &str) -> Option<char> {
    Some(match n {
        "amp" => '&',
        "lt" => '<',
        "gt" => '>',
        "quot" => '"',
        "apos" => '\'',
        "nbsp" => '\u{a0}',
        "ndash" => '–',
        "mdash" => '—',
        "hellip" => '…',
        "lsquo" => '‘',
        "rsquo" => '’',
        "ldquo" => '“',
        "rdquo" => '”',
        "bull" => '•',
        "middot" => '·',
        "euro" => '€',
        "pound" => '£',
        "copy" => '©',
        "deg" => '°',
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_reads_as_lines_without_its_tags() {
        let p = read(
            "<html>\r\n<head><title>Trip</title><style>p{color:red}</style></head>\r\n<body data-absolute-enabled=\"true\" style=\"font-size:11pt\">\r\n<div id=\"d\" style='left:48px'>\n<h1>Goa   plan</h1>\n<p>Fly on <b>Friday</b>,\n back Monday</p><p>&nbsp;</p><ul><li>towels</li><li>sun&nbsp;cream</li></ul>one<br/>two<br />\n<table><tr><td>Hotel</td><td>4,000</td></tr></table><img alt=\"a > b\" src=\"https://x.example/1\" /><object data-attachment=\"tickets.pdf\" /></div></body></html>",
        );
        assert_eq!(p.text, "Goa plan\nFly on Friday, back Monday\n\n- towels\n- sun cream\none\ntwo\nHotel | 4,000");
        assert_eq!(p.extras, 2);
    }

    #[test]
    fn what_looks_like_a_tag_stays_text_and_is_decoded_once() {
        assert_eq!(read("<p>&lt;b&gt;bold&lt;/b&gt; &amp;lt;i&amp;gt; &#39;q&#x27; &quot;x&quot; caf&#233; &hellip; &unknown; AT&T</p>").text, "<b>bold</b> &lt;i&gt; 'q' \"x\" café … &unknown; AT&T");
        // Not tags at all, and ones never closed: nothing is lost.
        assert_eq!(read("1 < 2 and <3").text, "1 < 2 and <3");
        assert_eq!(read("before <p unclosed").text, "before <p unclosed");
        assert_eq!(read("a <!-- hidden --> b <!-- open").text, "a b <!-- open");
        assert_eq!(read("<p title=\"never closed>text</p>").text, "text");
        // Scripts go whole; one never closed loses only its tag.
        assert_eq!(read("a<script>alert('</p>')</script>b").text, "ab");
        assert_eq!(read("<head>still here").text, "still here");
        // Characters that print nothing go; other scripts and emoji stay.
        assert_eq!(read("<p>न&#1;म&#0;स्ते 👋 &#xD800;</p>").text, "नमस्ते 👋");
        assert_eq!(read("").text, "");
    }

    #[test]
    fn onenotes_own_shapes_read_well() {
        // A list item's and a cell's paragraph.
        assert_eq!(read("<ul><li><p>one</p></li><li></li><li><p>two</p></li></ul><p>after</p>").text, "- one\n- two\nafter");
        assert_eq!(read("<table><tr><td><p>a</p></td><td><p>b</p><p>c</p></td></tr><tr><td></td><td>d</td></tr></table>").text, "a | b c\n | d");
    }

    #[test]
    fn a_page_made_to_be_slow_isnt() {
        let start = std::time::Instant::now();
        for piece in ["<p", "<p \">\" ", "<script>", "<!--", "<head><p '", "&#", "&amp", "<"] {
            read(&piece.repeat((2 << 20) / piece.len()));
        }
        assert!(start.elapsed() < std::time::Duration::from_secs(20), "{:?}", start.elapsed());
    }
}
