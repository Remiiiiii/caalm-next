import { escapeHtml } from "@/lib/email/signature";

type PrintableMail = {
	subject?: string;
	from?: string;
	to?: string;
	date?: string;
	bodyHtml?: string;
	bodyText?: string;
};

function openPrintableMailWindow(
	message: PrintableMail,
	options?: { pdfHint?: boolean },
): Window | null {
	const title = message.subject?.trim() || "(No subject)";
	const bodyHtml = (message.bodyHtml || "").trim();
	const body = bodyHtml
		? bodyHtml
		: `<pre style="white-space:pre-wrap;font:14px/1.55 'Segoe UI',Helvetica,Arial,sans-serif;color:#334155;">${escapeHtml(message.bodyText || "")}</pre>`;

	const w = window.open("", "_blank", "noopener,noreferrer");
	if (!w) return null;

	const hint = options?.pdfHint
		? `<p class="hint">In the print dialog, choose <strong>Save as PDF</strong> as the printer.</p>`
		: "";

	w.document.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: 'Segoe UI', Helvetica, Arial, sans-serif; padding: 24px; color: #334155; }
  h1 { font-size: 18px; margin: 0 0 8px; color: #1e293b; }
  .meta { font-size: 12px; color: #64748b; margin-bottom: 16px; line-height: 1.5; }
  .hint { font-size: 12px; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px; margin: 0 0 16px; }
  hr { border: 0; border-top: 1px solid #e2e8f0; margin: 0 0 16px; }
  @media print { .hint { display: none; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  ${hint}
  <div class="meta">
    From: ${escapeHtml(message.from || "")}<br />
    To: ${escapeHtml(message.to || "")}<br />
    ${escapeHtml(message.date || "")}
  </div>
  <hr />
  ${body}
</body>
</html>`);
	w.document.close();
	w.focus();
	window.setTimeout(() => {
		w.print();
	}, 250);
	return w;
}

/** Open a print-friendly window for one mail message. */
export function printMailMessage(message: PrintableMail): void {
	openPrintableMailWindow(message);
}

/**
 * Open the print dialog so the user can pick Save as PDF.
 * Browsers do not let a page write a real PDF file without a print step.
 */
export function saveMailMessageAsPdf(message: PrintableMail): void {
	openPrintableMailWindow(message, { pdfHint: true });
}
