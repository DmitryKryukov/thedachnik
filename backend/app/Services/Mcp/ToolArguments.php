<?php

namespace App\Services\Mcp;

/** Подмножество JSON Schema, используемое инструментами сервера. */
final class ToolArguments
{
    private const COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'violet', 'pink'];

    private const ICONS = ['folder', 'task-list', 'team', 'calendar', 'case', 'flask', 'pencil', 'signal', 'code-block', 'rocket', 'rocket-stroke', 'fire', 'flag', 'cross', 'pause', 'play', 'bug-fill', 'new-component', 'improvement', 'tokens', 'docs', 'epic', 'other', 'sprint'];

    public static function schema(McpTool $tool): array
    {
        $schema = $tool->schema;
        $schema['additionalProperties'] = false;
        if ($tool->writable) {
            $schema['properties'] += [
                'dry_run' => ['type' => 'boolean', 'description' => 'Preview changes without saving.'],
                'expected_revision' => ['type' => 'integer', 'description' => 'Use baseRevision from preview. Required to commit bulk changes and board deletion.'],
                'operation_id' => ['type' => 'string', 'description' => 'Unique retry key for this token. Replays the same response for 24 hours.'],
            ];
        }
        foreach ($schema['properties'] as $key => &$rule) {
            $types = (array) $rule['type'];
            if (in_array('string', $types, true)) {
                $rule['maxLength'] = match ($key) {
                    'id', 'operation_id' => 64,
                    'description', 'text' => 262144,
                    'title', 'query' => 4096,
                    default => 191,
                };
                if (in_array($key, ['color', 'icon'], true)) {
                    $rule['enum'] = $key === 'color' ? self::COLORS : self::ICONS;
                    if (in_array('null', $types, true)) {
                        $rule['enum'][] = null;
                    }
                }
            }
            if ($rule['type'] === 'integer') {
                $rule['minimum'] = $key === 'limit' ? 1 : 0;
                if ($key === 'limit') {
                    $rule['maximum'] = 200;
                }
            }
            if ($rule['type'] === 'array') {
                $rule['maxItems'] = 1000;
                $rule['items']['maxLength'] = 191;
            }
        }

        return $schema;
    }

    public static function validate(McpTool $tool, array $args): void
    {
        $schema = self::schema($tool);
        foreach ($schema['required'] ?? [] as $key) {
            if (! array_key_exists($key, $args)) {
                throw new McpToolException('invalid_argument', "$key is required");
            }
        }
        foreach ($args as $key => $value) {
            $rule = $schema['properties'][$key] ?? null;
            if (! $rule || ! self::valid($value, $rule, (string) $key)) {
                throw new McpToolException('invalid_argument', "Invalid argument: $key");
            }
        }
        if (isset($args['cut'])) {
            $cut = $args['cut'];
            if (($cut !== 'track' && (isset($args['complete_on_move']) || isset($args['excluded_from_cuts'])))
                || (! in_array($cut, ['tag', 'type'], true) && isset($args['complete_on_add']))
                || ($cut === 'assignee' && array_key_exists('icon', $args))) {
                throw new McpToolException('invalid_argument', 'This property is unavailable for this cut');
            }
        }
        if (isset($args['id']) && ($args['id'] !== trim($args['id']) || $args['id'] === BoardQuery::NONE)) {
            throw new McpToolException('invalid_argument', 'Invalid id');
        }
        if ($tool->name === 'board_export' && (isset($args['cut']) !== isset($args['value']) || isset($args['task'],$args['cut']))) {
            throw new McpToolException('invalid_argument', 'Choose a task or provide both cut and value');
        }
        if (($args['position'] ?? null) === 'after' && ! isset($args['after_task']) && $tool->name !== 'task_duplicate') {
            throw new McpToolException('invalid_argument', 'after_task is required');
        }
    }

    private static function valid(mixed $value, array $rule, string $key): bool
    {
        $type = match (get_debug_type($value)) {
            'int' => 'integer',
            'bool' => 'boolean',
            default => get_debug_type($value),
        };
        if (! in_array($type, (array) $rule['type'], true)
            || (isset($rule['enum']) && ! in_array($value, $rule['enum'], true))) {
            return false;
        }
        if (is_array($value)) {
            if (! array_is_list($value) || count($value) > $rule['maxItems']) {
                return false;
            }
            foreach ($value as $entry) {
                if (! self::valid($entry, $rule['items'], $key)) {
                    return false;
                }
            }
        }
        if (is_string($value)) {
            return mb_strlen($value) <= $rule['maxLength'] && ! str_contains($value, "\0")
                && (in_array($key, ['description', 'query'], true) || trim($value) !== '');
        }

        return ! is_int($value) || ($value >= $rule['minimum'] && $value <= ($rule['maximum'] ?? PHP_INT_MAX));
    }
}
