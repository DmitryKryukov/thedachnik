<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Task extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'tasks';

    protected $keyType = 'string';

    protected $fillable = [
        'user_id',
        'board_id',
        'id', 'key', 'track_id', 'title', 'description', 'status', 'created_at',
        'type', 'priority', 'tags', 'assignees', 'archived', 'position',
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
            'tags' => 'array',
            'assignees' => 'array',
            'archived' => 'boolean',
        ];
    }
}
