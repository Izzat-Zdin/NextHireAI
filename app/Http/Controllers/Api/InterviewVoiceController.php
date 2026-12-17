<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/**
 * POST /api/interview/speak : the interviewer's line as MP3, from Deepgram.
 * English uses Aura-2 (/v1/speak); Malay uses Deepgram's Flux Indonesian voices (/v2/speak), the closest
 * natural voices Deepgram offers for Malay. The key stays on the server. The room falls back to the
 * browser's own voice if this fails or is switched off (DEEPGRAM_VOICE=false).
 */
class InterviewVoiceController extends Controller
{
    /** persona => [English voice, Malay voice] */
    private const VOICES = [
        'friendly' => ['aura-2-iris-en', 'flux-dewi-id'],   // Aisyah: friendly HR lead
        'strict' => ['aura-2-saturn-en', 'flux-fajar-id'],  // Encik Faiz: strict tech lead
        'neutral' => ['aura-2-athena-en', 'flux-dewi-id'],  // Ms. Mei Ling: calm senior manager
    ];

    public function speak(Request $request): Response
    {
        $key = config('services.deepgram.key');
        abort_unless(filled($key) && config('services.deepgram.voice'), 503, 'The interviewer voice is not configured.');

        $data = $request->validate([
            'text' => ['required', 'string', 'max:1000'],
            'persona' => ['required', 'in:friendly,strict,neutral'],
            'language' => ['required', 'in:en,ms'],
        ]);

        $malay = $data['language'] === 'ms';
        $model = self::VOICES[$data['persona']][$malay ? 1 : 0];
        $url = ($malay ? 'https://api.deepgram.com/v2/speak' : 'https://api.deepgram.com/v1/speak').'?'.http_build_query(['model' => $model]);

        $response = Http::withHeaders(['Authorization' => 'Token '.$key])
            ->timeout(25)
            ->post($url, ['text' => $data['text']]);

        if (! $response->successful()) {
            Log::warning('Deepgram voice failed', ['model' => $model, 'status' => $response->status(), 'body' => mb_substr($response->body(), 0, 300)]);
            abort(502, 'The interviewer voice service did not respond.');
        }

        return response($response->body(), 200, [
            'Content-Type' => 'audio/mpeg',
            // Same text, same voice: let the browser reuse it (e.g. "Repeat question").
            'Cache-Control' => 'private, max-age=86400',
        ]);
    }
}
