/**
 * Serializes structured data for inline <script type="application/ld+json">
 * while escaping `<` to prevent `</script>` tag breakout if upstream synced
 * catalog content ever contains raw HTML/script delimiters.
 */
export function safeJsonLd(data: unknown): string {
    return JSON.stringify(data).replace(/</g, '\\u003c');
}
