/**
 * Optional: normalize messy pilot text into one line the rule-based parser understands.
 * Requires VITE_OPENAI_API_KEY (exposed in browser — dev/local only recommended).
 */

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';

function getKey(): string | null {
  const k = import.meta.env.VITE_OPENAI_API_KEY?.trim();
  return k || null;
}

function getModel(): string {
  const m = import.meta.env.VITE_OPENAI_MODEL?.trim();
  return m || 'gpt-4o-mini';
}

/** Returns a single command line (e.g. "fly to London") or null on skip / failure. */
export async function normalizePilotLineViaOpenAI(pilotText: string): Promise<string | null> {
  const apiKey = getKey();
  if (!apiKey) return null;

  const system = [
    'You convert informal pilot requests into ONE short English command for a flight sim copilot.',
    'Output ONLY compact JSON: {"line":"<command>"} with no markdown.',
    'Examples of line values:',
    '- fly to <city or airport name or code>',
    '- set origin <place>',
    '- take off',
    '- land',
    '- FL 350',
    '- engine on',
    '- engine off',
    '- pause',
    '- resume',
    '- help',
    'If the message is not an aviation / sim command (small talk only), output {"line":"help"}.',
  ].join(' ');

  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: getModel(),
        temperature: 0.2,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: pilotText.slice(0, 500) },
        ],
      }),
    });

    if (!res.ok) {
      console.warn('OpenAI copilot:', res.status, await res.text().catch(() => ''));
      return null;
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const raw = data.choices?.[0]?.message?.content?.trim() ?? '';
    const jsonText = raw.replace(/^```(?:json)?\s*/iu, '').replace(/\s*```$/u, '').trim();
    const parsed = JSON.parse(jsonText) as { line?: string };
    const line = typeof parsed.line === 'string' ? parsed.line.trim() : '';
    return line.length > 0 ? line : null;
  } catch (e) {
    console.warn('OpenAI copilot failed', e);
    return null;
  }
}

export function hasOpenAiCopilotConfigured(): boolean {
  return Boolean(getKey());
}
