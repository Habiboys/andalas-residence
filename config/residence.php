<?php

return [
    'timezone' => 'Asia/Jakarta',
    'kipk_personal_payment_cohorts' => [2026],
    'registration_fee' => (float) env('RESIDENCE_REGISTRATION_FEE', 0),
    'letter_signer' => env('RESIDENCE_LETTER_SIGNER', 'Fatmasari, Amd.Kep'),
    'payment_reminder_offsets_days' => [30, 15, 7, 3, 2, 1, 0, -1, -3, -7],
    'payment_reminder_monthly_offsets_days' => [3, 2, 1, 0, -1, -3, -7],
    'email_verification_code_ttl_minutes' => 15,
    'email_verification_resend_cooldown_seconds' => 60,
    'email_verification_max_attempts' => 5,
];
