import { singleton } from 'tsyringe'
import { FileService } from '~/modules/file/public'
import { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'

@singleton()
export class FileAudioUrlProvider implements IAudioUrlProvider {
  constructor(private readonly fileService: FileService) {}

  public async getUrl(audioFileId: string): Promise<string> {
    return await this.fileService.getDownloadUrl(audioFileId)
  }
}
