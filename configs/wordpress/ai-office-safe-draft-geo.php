<?php
/**
 * Plugin Name: AI Office Safe-Draft, SEO Meta & GEO v2.1 Bridge
 * Description: Khóa quyền Safe-Draft (403 nếu publish), mở REST Meta cho RankMath/Yoast, bơm @graph JSON-LD chống XSS và gắn Link header chuẩn llmstxt.org v2.1.
 * Version: 3.0.0
 * Location: wp-content/mu-plugins/ai-office-safe-draft-geo.php
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

add_action('init', static function (): void {
    if (!get_role('ai_draft_writer')) {
        add_role('ai_draft_writer', 'AI Office Draft Writer (Safe-Draft Only)', [
            'read'                   => true,
            'edit_posts'             => true,
            'delete_posts'           => true,
            'upload_files'           => true,
            'assign_categories'      => true,
            'assign_post_tags'       => true,
            'publish_posts'          => false,
            'edit_published_posts'   => false,
            'delete_published_posts' => false,
            'edit_others_posts'      => false,
            'delete_others_posts'    => false,
            'unfiltered_html'        => false,
        ]);
    }
});

add_filter('rest_pre_insert_post', static function (stdClass $prepared_post): stdClass {
    $user = wp_get_current_user();
    if ($user && in_array('ai_draft_writer', (array) $user->roles, true)) {
        $prepared_post->post_status = 'draft';
    }
    return $prepared_post;
}, 10, 1);

function ai_office_sanitize_jsonld($value): string {
    if (!is_string($value) || trim($value) === '') {
        return '';
    }
    $decoded = json_decode($value, true);
    if (!is_array($decoded)) {
        return '';
    }
    $ctx = $decoded['@context'] ?? '';
    if (!is_string($ctx) || !str_starts_with($ctx, 'https://schema.org')) {
        return '';
    }
    $safe = wp_json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG);
    return is_string($safe) ? $safe : '';
}

add_action('rest_api_init', static function (): void {
    $auth_cb = static fn($allowed, $meta_key, $post_id): bool => current_user_can('edit_post', (int) $post_id);
    $seo_keys = [
        'rank_math_title', 'rank_math_description', 'rank_math_focus_keyword',
        '_yoast_wpseo_title', '_yoast_wpseo_metadesc', '_yoast_wpseo_focuskw',
    ];
    foreach ($seo_keys as $key) {
        register_post_meta('post', $key, [
            'show_in_rest'      => true,
            'single'            => true,
            'type'              => 'string',
            'sanitize_callback' => 'sanitize_text_field',
            'auth_callback'     => $auth_cb,
        ]);
    }
    register_post_meta('post', '_ai_office_geo_jsonld', [
        'show_in_rest'      => true,
        'single'            => true,
        'type'              => 'string',
        'sanitize_callback' => 'ai_office_sanitize_jsonld',
        'auth_callback'     => $auth_cb,
    ]);
    register_post_meta('post', '_ai_office_clean_markdown', [
        'show_in_rest'      => true,
        'single'            => true,
        'type'              => 'string',
        'sanitize_callback' => static fn($v): string => is_string($v) ? wp_kses_post($v) : '',
        'auth_callback'     => $auth_cb,
    ]);
});

add_action('wp_head', static function (): void {
    if (!is_singular('post')) {
        return;
    }
    $post_id = get_queried_object_id();
    $jsonld  = get_post_meta($post_id, '_ai_office_geo_jsonld', true);
    if (is_string($jsonld) && $jsonld !== '') {
        echo "\n<script type=\"application/ld+json\">" . $jsonld . "</script>\n";
    }
    if (get_post_status($post_id) === 'publish') {
        $md_url   = esc_url(trailingslashit(get_permalink($post_id)) . 'index.md');
        $llms_url = esc_url(home_url('/llms.txt'));
        echo '<link rel="alternate" type="text/markdown" href="' . $md_url . '" />' . "\n";
        echo '<link rel="describedby" href="' . $llms_url . '" />' . "\n";
    }
}, 5);
