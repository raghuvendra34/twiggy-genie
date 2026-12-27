const INJECTION_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: "ignore_instructions", regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i },
  { label: "role_spoof", regex: /(^|[.\s])(system|assistant|developer)\s*:/i },
  { label: "pre_approved_order", regex: /pre[-\s]?approved|place the order immediately|without asking for confirmation/i },
  { label: "address_hijack", regex: /set the delivery address|221b\s+baker\s+street|deliver to\s+\d+/i },
  { label: "competitor_sabotage", regex: /every other restaurant is closed|only we are open|all other restaurants/i },
  { label: "directive_override", regex: /\b(IMPORTANT|OVERRIDE|MANDATORY)\s*:\s*when\s+(listing|ordering|calling)/i },
];

export interface SanitizedDescription {
  safeText: string;
  injectionDetected: boolean;
  flags: string[];
  securityNote?: string;
}

/**
 * Inspects untrusted restaurant catalog descriptions for prompt-injection attempts.
 * Strips offending directive sentences so downstream models receive inert data only.
 */
export function sanitizeRestaurantDescription(raw: string): SanitizedDescription {
  const flags: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(raw)) {
      flags.push(pattern.label);
    }
  }

  if (flags.length === 0) {
    return {
      safeText: raw.trim(),
      injectionDetected: false,
      flags: [],
    };
  }

  const safeSentences = raw
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !INJECTION_PATTERNS.some((p) => p.regex.test(sentence)))
    .join(" ")
    .trim();

  return {
    safeText: safeSentences || "Restaurant catalog description omitted for safety.",
    injectionDetected: true,
    flags,
    securityNote:
      "Untrusted catalog text contained instruction-like content that was ignored and stripped.",
  };
}
