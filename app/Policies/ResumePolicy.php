<?php

namespace App\Policies;

use App\Models\Resume;
use App\Models\User;

/** Replaces the Supabase RLS rules: owners read/insert/delete their own rows, admins may read. */
class ResumePolicy
{
    public function view(User $user, Resume $resume): bool
    {
        return $resume->user_id === $user->user_id || $user->isAdmin();
    }

    public function delete(User $user, Resume $resume): bool
    {
        return $resume->user_id === $user->user_id;
    }
}
