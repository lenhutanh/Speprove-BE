export type TTSAudioRequest = {
  text: string
  voiceCode: string
  speed: number
  pitch: number
}

export type TTSAudioResult = {
  fileId: string
  audioUrl: string
}

export type TTSAudioOptions = {
  partial?: boolean
}
