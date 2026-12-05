<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Type extends Model
{
    public $timestamps = false;

    protected $table = 'types';

    protected $fillable = [
        'user_id',
        'board_id',
        'name', 'color', 'icon', 'client_id', 'separator',
        'complete_on_add', 'archived', 'position',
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
            'separator' => 'boolean',
            'complete_on_add' => 'boolean',
            'archived' => 'boolean',
        ];
    }
}
