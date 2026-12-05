<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class ProfileUpdateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<string>|string> */
    public function rules(): array
    {
        // Новый код-пароль — произвольный текст; пустое значение означает
        // «не менять» и отсекается ConvertEmptyStringsToNull до withValidator.
        return [
            'name' => ['nullable', 'string', 'max:191'],
            'code' => ['nullable', 'string', 'max:191'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $name = $this->input('name');
            $code = $this->input('code');
            if ($name === null && $code === null) {
                $validator->errors()->add('name', 'nothing_to_update');
            }
        });
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return [
            'name.string' => 'name_required',
            'name.max' => 'name_too_long',
            'code.string' => 'code_invalid',
            'code.max' => 'code_too_long',
        ];
    }
}
