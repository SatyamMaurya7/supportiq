export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (process.env.NODE_ENV === "production" && !process.env.SMTP_URL) {
    console.warn("SMTP_URL is not set, email was not sent");
    return;
  }
  console.log(`\n[DEV MAIL] to: ${to}\nsubject: ${subject}\n${text}\n`);
}