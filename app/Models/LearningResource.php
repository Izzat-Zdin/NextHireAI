<?php

namespace App\Models;

use App\Casts\PgTextArray;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LearningResource extends Model
{
    use HasUuids;

    protected $table = 'learning_resources';

    protected $primaryKey = 'resource_id';

    protected $keyType = 'string';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = [
        'title',
        'resource_type',
        'skill_name',
        'resource_url',
        'skill_tags',
    ];

    protected function casts(): array
    {
        return [
            'skill_tags' => PgTextArray::class,
        ];
    }

    public function progress(): HasMany
    {
        return $this->hasMany(
            LearningProgress::class,
            'resource_id',
            'resource_id'
        );
    }
}