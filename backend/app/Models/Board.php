<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Board extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'boards';

    protected $keyType = 'string';

    protected $fillable = [
        'user_id',
        'id', 'name', 'color', 'icon', 'position',
    ];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
