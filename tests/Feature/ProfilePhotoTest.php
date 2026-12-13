<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * Module 1 profile photo: POST/DELETE /api/profile/photo and GET /profile/photo/{user}.
 *
 * Builds only the users table, and only after confirming the connection is the in-memory
 * SQLite database from phpunit.xml, so it can never touch the shared Supabase database.
 */
class ProfilePhotoTest extends TestCase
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

    private function makeUser(array $attributes = []): User
    {
        $user = new User;
        $user->forceFill(array_merge([
            'user_id' => (string) Str::uuid(),
            'full_name' => 'Test User',
            'email' => Str::random(8).'@example.test',
            'password' => 'password123',
            'role' => 'user',
            'status' => 'active',
            'email_verified_at' => now(),
        ], $attributes))->save();

        return $user;
    }

    /** A real (black, greyscale) PNG of the given size, as a data URL. Built by hand so GD is not needed. */
    private function pngDataUrl(int $width = 4, int $height = 4): string
    {
        $chunk = fn (string $type, string $data) => pack('N', strlen($data)).$type.$data.pack('N', crc32($type.$data));
        $rows = str_repeat("\0".str_repeat("\0", $width), $height); // filter byte + one byte per pixel

        $bytes = "\x89PNG\r\n\x1a\n"
            .$chunk('IHDR', pack('NNCCCCC', $width, $height, 8, 0, 0, 0, 0))
            .$chunk('IDAT', gzcompress($rows))
            .$chunk('IEND', '');

        return 'data:image/png;base64,'.base64_encode($bytes);
    }

    public function test_user_can_upload_a_photo_and_it_is_served_back(): void
    {
        $user = $this->makeUser();

        $response = $this->actingAs($user)->postJson('/api/profile/photo', ['photo' => $this->pngDataUrl()]);

        $response->assertOk();
        $url = $response->json('avatar_url');
        $this->assertStringStartsWith('/profile/photo/'.$user->user_id.'?v=', $url);
        $this->assertTrue($user->fresh()->hasUploadedPhoto());

        $image = $this->actingAs($user)->get($url);
        $image->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->assertNotFalse(getimagesizefromstring($image->getContent()));
    }

    public function test_photo_url_changes_when_the_photo_changes(): void
    {
        $user = $this->makeUser();

        $first = $this->actingAs($user)->postJson('/api/profile/photo', ['photo' => $this->pngDataUrl(4, 4)])->json('avatar_url');
        $second = $this->actingAs($user)->postJson('/api/profile/photo', ['photo' => $this->pngDataUrl(8, 8)])->json('avatar_url');

        $this->assertNotSame($first, $second);
    }

    public function test_non_images_are_rejected(): void
    {
        $user = $this->makeUser();

        $this->actingAs($user)
            ->postJson('/api/profile/photo', ['photo' => 'data:image/png;base64,'.base64_encode('<?php echo 1; ?>')])
            ->assertStatus(422)->assertJsonValidationErrors('photo');

        $this->actingAs($user)
            ->postJson('/api/profile/photo', ['photo' => 'data:text/html;base64,'.base64_encode('<b>x</b>')])
            ->assertStatus(422)->assertJsonValidationErrors('photo');

        $this->assertNull($user->fresh()->avatar_url);
    }

    public function test_oversized_images_are_rejected(): void
    {
        $user = $this->makeUser();

        $this->actingAs($user)
            ->postJson('/api/profile/photo', ['photo' => $this->pngDataUrl(1500, 10)])
            ->assertStatus(422)->assertJsonValidationErrors('photo');
    }

    public function test_user_can_remove_their_photo(): void
    {
        $user = $this->makeUser();
        $this->actingAs($user)->postJson('/api/profile/photo', ['photo' => $this->pngDataUrl()])->assertOk();

        $this->actingAs($user)->deleteJson('/api/profile/photo')->assertOk()->assertJson(['avatar_url' => null]);
        $this->assertNull($user->fresh()->avatar_url);
    }

    public function test_provider_photo_urls_pass_through_unchanged(): void
    {
        $user = $this->makeUser(['avatar_url' => 'https://lh3.googleusercontent.com/a/photo']);

        $this->assertSame('https://lh3.googleusercontent.com/a/photo', $user->toProfileArray()['avatar_url']);
        $this->assertFalse($user->hasUploadedPhoto());
    }

    public function test_guests_cannot_upload_or_view_photos(): void
    {
        $user = $this->makeUser();

        $this->postJson('/api/profile/photo', ['photo' => $this->pngDataUrl()])->assertUnauthorized();
        $this->get('/profile/photo/'.$user->user_id)->assertRedirect('/login');
    }

    public function test_user_without_uploaded_photo_returns_404(): void
    {
        $user = $this->makeUser();

        $this->actingAs($user)->get('/profile/photo/'.$user->user_id)->assertNotFound();
    }
}
