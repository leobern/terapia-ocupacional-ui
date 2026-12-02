import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@environments/environment';
import { firstValueFrom, timeout } from 'rxjs';

import { AudioTranscriber } from './audio-transcriber';
import { ConnectivityService } from './connectivity.service';

/**
 * Tempo máximo de espera pela transcrição. Cobre a espera na fila do servidor, a chamada ao motor e a partida a
 * frio do serviço (a primeira transcrição após um período parado é mais lenta); ao estourar, o usuário digita.
 */
export const TRANSCRIBE_TIMEOUT_MS = 100_000;

/** Corpo de `POST /api/v1/transcricoes` (openapi/transcricao-api.yaml). */
interface TranscricaoResponse {
  readonly text: string;
  readonly semFala: boolean;
}

/**
 * Transcrição real: envia o áudio gravado ao backend e devolve o TEXTO para o usuário rever (nunca envia sozinho).
 * `''` = nada reconhecido ou só silêncio; rejeição = sem rede, serviço indisponível/ocupado, tempo esgotado ou áudio
 * recusado, e em todos o consumidor mantém o campo para digitação (cadastro manual sempre existe).
 */
@Injectable()
export class HttpAudioTranscriber extends AudioTranscriber {
  private readonly http = inject(HttpClient);
  private readonly connectivity = inject(ConnectivityService);
  private readonly url = `${environment.apiBaseUrl}/v1/transcricoes`;

  async transcribe(audio: Blob): Promise<string> {
    if (!this.connectivity.online()) {
      throw new Error('Transcrição exige conexão');
    }
    if (audio.size === 0) {
      return '';
    }
    const response = await firstValueFrom(
      this.http
        .post<TranscricaoResponse>(this.url, audio, {
          headers: { 'Content-Type': audio.type || 'application/octet-stream' },
        })
        .pipe(timeout(TRANSCRIBE_TIMEOUT_MS)),
    );

    return response.semFala ? '' : response.text.trim();
  }
}
