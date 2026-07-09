<?php
// Prevent caching of responses
header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
header("Cache-Control: post-check=0, pre-check=0", false);
header("Pragma: no-cache");

// Set content type and encoding
header("Content-Type: application/json; charset=UTF-8");

// Allow CORS (Cross-Origin Resource Sharing)
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

// Only allow GET requests
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(["error" => "Method Not Allowed"]);
    exit;
}

// Check parameter presence
if (!isset($_GET['id'])) {
    http_response_code(400);
    echo json_encode(["error" => "Missing required parameter 'id'"]);
    exit;
}

$id = trim($_GET['id']);

// Validate format (Case-insensitive match for STE####### or STI####### where # is a digit)
if (!preg_match('/^(STE|STI)\d{8}$/i', $id)) {
    http_response_code(400);
    echo json_encode(["error" => "Invalid ID format"]);
    exit;
}

// Path to the JSON database
$db_path = __DIR__ . '/data/employees.json';

if (!file_exists($db_path)) {
    http_response_code(500);
    echo json_encode(["error" => "Database file not found"]);
    exit;
}

$json_data = file_get_contents($db_path);
if ($json_data === false) {
    http_response_code(500);
    echo json_encode(["error" => "Failed to read database"]);
    exit;
}

$employees = json_decode($json_data, true);
if (json_last_error() !== JSON_ERROR_NONE) {
    http_response_code(500);
    echo json_encode(["error" => "Database parsing error"]);
    exit;
}

// Search matching record case-insensitively
$match = null;
$normalized_id = strtolower($id);
foreach ($employees as $employee) {
    if (isset($employee['id']) && strtolower(trim($employee['id'])) === $normalized_id) {
        $match = $employee;
        break;
    }
}

if ($match) {
    echo json_encode($match);
} else {
    http_response_code(404);
    echo json_encode(["error" => "Record not found"]);
}
