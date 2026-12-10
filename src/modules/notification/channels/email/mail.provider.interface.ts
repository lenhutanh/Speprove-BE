export interface IMailProvider {
  send(to: string, subject: string, htmlContent: string): Promise<unknown>
}
