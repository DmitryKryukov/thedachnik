<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Track extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'tracks';

    protected $keyType = 'string';

    protected $fillable = [
        'user_id',
        'board_id',
        'id', 'name', 'color', 'icon', 'archived', 'separator',
        'excluded_from_cuts', 'complete_on_move', 'position',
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
            'archived' => 'boolean',
            'separator' => 'boolean',
            'excluded_from_cuts' => 'boolean',
            'complete_on_move' => 'boolean',
        ];
    }
}
