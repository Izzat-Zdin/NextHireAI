<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Module 1 change password: PUT /api/profile/password asks for the current password.
 *
 * Builds only the users table, and only on the in-memory SQLite database from phpunit.xml,
 * so it can never touch the shared Supabase database.
 */
class ProfilePasswordTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $this->assertSame('sqlite', DB::getDriverName(), 'Refusing to run: tests must use the in-memory SQLite database.');
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());

        $migration = require database_path('migrations/2026_11_14_041024_create_users_table.php');
        $migration->up();
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('users');
        parent::tearDown();
    }

    private function makeUser(?string $password = 'old-password'): User
    {
        $user = new User;
        $user->forceFill([
            'user_id' => (string) Str::uuid(),
            'full_name' => 'Test User',
            'email' => Str::random(8).'@example.test',
            'password' => $password,
            'role' => 'user',
            'status' => 'active',
        ])->save();

        return $user;
    }

    private function change(User $user, array $body)
    {
        return $this->actingAs($user)->putJson('/api/profile/password', $body);
    }

    public function test_the_right_current_password_changes_the_password(): void
    {
        $user = $this->makeUser();

        $this->change($user, ['current_password' => 'old-password', 'password' => 'new-password', 'password_confirmation' => 'new-password'])->assertOk();

        $this->assertTrue(Hash::check('new-password', $user->fresh()->password));
    }

    public function test_a_wrong_or_missing_current_password_changes_nothing(): void
    {
        $user = $this->makeUser();
        $new = ['password' => 'new-password', 'password_confirmation' => 'new-password'];

        $this->change($user, $new + ['current_password' => 'wrong-password'])
            ->assertStatus(422)
            ->assertJsonPath('errors.current_password.0', 'Your current password is not correct.');
        $this->change($user, $new)->assertStatus(422)->assertJsonValidationErrors('current_password');

        $this->assertTrue(Hash::check('old-password', $user->fresh()->password));
    }

    public function test_the_new_password_must_be_different(): void
    {
        $this->change($this->makeUser(), ['current_password' => 'old-password', 'password' => 'old-password', 'password_confirmation' => 'old-password'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('password');
    }

    public function test_an_account_without_a_password_cannot_set_one_here(): void
    {
        $user = $this->makeUser(null);

        $this->change($user, ['current_password' => 'anything', 'password' => 'new-password', 'password_confirmation' => 'new-password'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('current_password');
        $this->assertNull($user->fresh()->password);
    }
}
