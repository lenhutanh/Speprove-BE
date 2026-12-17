export interface IAudioUrlProvider {
  getUrl(audioFileId: string): Promise<string>
}
