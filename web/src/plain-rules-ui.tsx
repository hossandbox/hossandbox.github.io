import { useState } from 'preact/hooks';
import { PLAIN_RULES, type PlainRule } from './plain-rules.ts';

const SEARCH_TERMS = PLAIN_RULES.map((rule) => ({
  rule,
  text: [rule.title, rule.keywords, rule.answer, ...rule.how, rule.watch, rule.cite].join(' ').toLowerCase(),
}));

export function PlainRules({ onTry }: { onTry: (tool: NonNullable<PlainRule['tool']>, ruleId: string) => void }) {
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = SEARCH_TERMS.filter(({ text }) => words.every((word) => text.includes(word)));

  return (
    <>
      <h1 class="screen-title">Plain Rules</h1>
      <p class="muted small tool-sub">US federal interstate hours-of-service rules for property-carrying drivers (no Canada, Alaska, Hawaii, oilfield, or passenger rules; state intrastate rules can differ).</p>
      <p class="muted small plain-rules-note">Plain-language guide, not legal advice. Your ELD and the official FMCSA rules govern.</p>
      <input class="plain-rules-search" type="search" aria-label="Search Plain Rules" placeholder="Search Plain Rules" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      <section class="plain-rules-list" aria-labelledby="plain-rules-list-title">
        <h2 id="plain-rules-list-title">{words.length ? 'Search results' : 'Browse by situation'}</h2>
        {matches.length === 0 && <p class="muted" role="status">No rules match your search.</p>}
        {matches.map(({ rule: { id, title, answer, how, watch, cite, tool } }) => (
          <details class="plain-rule" name="plain-rules" key={id}>
            <summary>{title}</summary>
            <div class="plain-rule-body">
              <h3>Short answer</h3>
              <p>{answer}</p>
              <h3>How it works</h3>
              {how.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              <h3>Watch out</h3>
              <p>{watch}</p>
              <h3>The rule</h3>
              <p class="muted small">{cite}</p>
              <p class="muted small">Checked against the federal rules, Dec 2026.</p>
              {tool && (
                <>
                  <h3>Try it</h3>
                  <button type="button" class="mini" onClick={() => onTry(tool, id)}>
                    {tool === 'split' ? 'Open Split Lab' : 'Open Can I Legally Use It?'}
                  </button>
                </>
              )}
            </div>
          </details>
        ))}
      </section>
    </>
  );
}
