type ContactEmailInput = {
  name: string;
  email: string;
  message: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderContactEmail({
  name,
  email,
  message,
}: ContactEmailInput): string {
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email);
  const safeMessage = escapeHtml(message);
  const mailto = encodeURIComponent(email);

  return `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;background:#080808;color:#fff;padding:32px;border-radius:12px">
      <h2 style="color:#ff6b1a;margin:0 0 24px">New Contact Form Submission</h2>
      <table style="width:100%;border-collapse:collapse">
        <tr><td style="padding:8px 0;color:#999;width:80px">From</td><td style="padding:8px 0;color:#fff">${safeName}</td></tr>
        <tr><td style="padding:8px 0;color:#999">Email</td><td style="padding:8px 0;color:#ff6b1a"><a href="mailto:${mailto}" style="color:#ff6b1a">${safeEmail}</a></td></tr>
      </table>
      <hr style="border:1px solid #222;margin:20px 0"/>
      <p style="color:#ccc;line-height:1.7;white-space:pre-wrap">${safeMessage}</p>
    </div>
  `;
}

export function renderAdminEmail(message: string): string {
  const safeMessage = escapeHtml(message);

  return `
    <div style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;max-width:600px;margin:0 auto;background:#080808;color:#fff;padding:40px;border-radius:16px;border:1px solid #222">
      <div style="text-align:center;margin-bottom:30px">
        <img src="https://mohammedwaleed.dev/photo/avatar-mw.svg" alt="Mohammed Waleed" style="width:80px;height:80px;border-radius:50%;object-fit:cover;border:2px solid #ff6b1a;margin-bottom:16px" />
        <h2 style="margin:0;color:#fff;font-size:24px;letter-spacing:-0.5px">Mohammed Waleed</h2>
        <p style="margin:4px 0 0;color:#ff6b1a;font-size:12px;text-transform:uppercase;letter-spacing:2px">Full Stack Developer</p>
      </div>
      <hr style="border:none;border-top:1px solid #222;margin:0 0 30px" />
      <div style="font-size:15px;line-height:1.7;color:#d4d4d4;white-space:pre-wrap">${safeMessage}</div>
      <hr style="border:none;border-top:1px solid #222;margin:40px 0 20px" />
      <div style="text-align:center;color:#666;font-size:12px">
        <p style="margin:0">Sent directly from</p>
        <p style="margin:4px 0 0"><a href="https://mohammedwaleed.dev" style="color:#ff6b1a;text-decoration:none;font-weight:bold">mohammedwaleed.dev</a></p>
      </div>
    </div>
  `;
}
