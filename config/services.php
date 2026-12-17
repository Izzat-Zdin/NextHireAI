<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    // Optional: a transcriber that keeps "um", "uh" and "hmm", used only to count vocal fillers in spoken
    // interview answers (browser speech recognition drops them). Without a key the feature stays off.
    'deepgram' => [
        'key' => env('DEEPGRAM_API_KEY'),
        'model' => env('DEEPGRAM_MODEL', 'nova-2'),
        // Live transcript in the interview room, streamed from the browser straight to Deepgram with a
        // short-lived token. Needs a key with the Member role. Falls back to the browser's own recogniser.
        'live' => env('DEEPGRAM_LIVE', true),
        'live_model' => env('DEEPGRAM_LIVE_MODEL', 'nova-2'),
        // Interviewer voice: Aura-2 for English, Flux (Indonesian voices) for Malay. Browser voice if off or failing.
        'voice' => env('DEEPGRAM_VOICE', true),
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI', '/auth/google/callback'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
