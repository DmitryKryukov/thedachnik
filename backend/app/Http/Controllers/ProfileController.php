<?php

namespace App\Http\Controllers;

use App\Http\Requests\ProfileUpdateRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class ProfileController extends Controller
{
    public function update(ProfileUpdateRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $name = $request->input('name');

        if (is_string($name)) {
            $name = trim($name);
            if ($name === '') {
                return $this->fieldError('name', 'name_required');
            }
            if (mb_strtolower($name) !== mb_strtolower($user->name)
                && User::nameTakenCi($name)) {
                return $this->fieldError('name', 'name_taken');
            }
            $user->name = $name;
        }

        $code = $request->input('code');
        if (is_string($code)) {
            // 'hashed' cast шифрует код при записи.
            $user->password = $code;
        }

        $user->save();

        return response()->json(['user' => ['name' => $user->name]]);
    }

    public function destroy(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        // Доска удаляется каскадом по FK user_id на каждой таблице доски.
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $user->delete();

        return response()->json(null, 204);
    }

    private function fieldError(string $field, string $code): JsonResponse
    {
        return response()->json([
            'message' => $code,
            'errors' => [$field => [$code]],
        ], 422);
    }
}
