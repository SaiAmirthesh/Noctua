import nodemailer from 'nodemailer';
import type { Config } from '../config.js';
export class Mailer {
  constructor(private config: Config) {}
  async send(subject: string, html: string, text: string): Promise<void> {
    if (!this.config.SMTP_USER || !this.config.SMTP_PASS || !this.config.MAIL_TO)
      throw new Error('SMTP_USER, SMTP_PASS and MAIL_TO are required to send email.');
    const transport = nodemailer.createTransport({
      host: this.config.SMTP_HOST,
      port: this.config.SMTP_PORT,
      secure: this.config.SMTP_SECURE,
      auth: { user: this.config.SMTP_USER, pass: this.config.SMTP_PASS },
    });
    await transport.sendMail({
      from: this.config.MAIL_FROM || this.config.SMTP_USER,
      to: this.config.MAIL_TO,
      subject,
      html,
      text,
    });
  }
}
