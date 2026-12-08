extends Node2D

const MAP_SIZE := Vector2(1000, 700)
const LIGHT := Color("#e2e4e7")
const MID := Color("#a6afb7")
const INK := Color("#242831")
const SLATE := Color("#57616f")
const CYAN := Color("#88cfdf")
const RED := Color("#d58083")
const WEST := Vector2(260, 323)
const EAST := Vector2(740, 323)
const SKIP := Vector2(500, 567)
const INTAKE := Vector2(500, 495)

var bridge: JavaScriptObject
var panel := Node2D.new()
var frame: Dictionary = {
	"revision": -1, "capacity": 3, "size": 4, "lastAction": "", "lastResult": "",
	"status": "playing", "fast": false, "reduced": false, "variation": 0.0, "changedAt": 0.0,
}
var clock := 0.0
var sorter := INTAKE
var west_helper := Vector2(173, 255)
var east_helper := Vector2(827, 255)

func _ready() -> void:
	panel.show_behind_parent = true
	add_child(panel)
	panel.draw.connect(_draw_panel)
	get_viewport().size_changed.connect(_resize)
	_resize()
	if OS.has_feature("web"):
		bridge = JavaScriptBridge.get_interface("GAEngine")
		RenderingServer.frame_post_draw.connect(_publish_paint)

func _resize() -> void:
	scale = get_viewport_rect().size / MAP_SIZE
	panel.queue_redraw()
	queue_redraw()

func _process(delta: float) -> void:
	clock += delta
	var updated := false
	if bridge:
		# Use the same monotonic clock as the browser shell, including paused-clock replays.
		clock = bridge.now()
		var json: String = bridge.frame(frame.revision)
		if not json.is_empty():
			frame = JSON.parse_string(json)
			updated = true
	if updated or not (frame.fast or frame.reduced):
		queue_redraw()

func _publish_paint() -> void:
	bridge.paint(frame.revision, sorter.x, sorter.y - 28.0, west_helper.x, west_helper.y - 28.0,
		east_helper.x, east_helper.y - 28.0)

func _draw_panel() -> void:
	panel.draw_rect(Rect2(Vector2.ZERO, MAP_SIZE), INK)
	for x in range(40, 1000, 40):
		panel.draw_line(Vector2(x, 0), Vector2(x, 700), SLATE.darkened(0.45), 1)
	for y in range(40, 700, 40):
		panel.draw_line(Vector2(0, y), Vector2(1000, y), SLATE.darkened(0.45), 1)

	for slot: Vector2 in [WEST, EAST, SKIP]:
		var bounds := Rect2(slot - Vector2(88, 42), Vector2(176, 84))
		panel.draw_rect(bounds, SLATE.darkened(0.25))
		panel.draw_rect(bounds, MID, false, 3)
	panel.draw_line(INTAKE, WEST + Vector2(0, 65), SLATE, 9)
	panel.draw_line(INTAKE, EAST + Vector2(0, 65), SLATE, 9)
	panel.draw_circle(INTAKE, 60, SLATE, false, 3)
	panel.draw_rect(Rect2(226, 193, 548, 73), INK)
	panel.draw_rect(Rect2(226, 193, 548, 73), MID, false, 2)

func _draw() -> void:
	var static_motion: bool = frame.fast or frame.reduced
	var t := 0.0 if static_motion else clock
	var age := maxf(0.0, clock - float(frame.changedAt))
	var has_action: bool = not frame.lastAction.is_empty()
	var moving := has_action and not static_motion and age < 0.87
	var progress := 1.0 if static_motion else clampf(age / 0.86, 0.0, 1.0)
	var route := -1 if frame.lastAction == "left" else (1 if frame.lastAction == "right" else 0)
	var gate := WEST if route < 0 else (EAST if route > 0 else SKIP)
	var clear: bool = frame.lastResult == "clear"

	for i in range(35):
		var x := 25.0 + (i % 7) * 146.0 + 39.0 * sin(t * (3.0 + frame.variation * 2.0) + i)
		var y := 385.0 + i * 5.9
		draw_line(Vector2(x, y), Vector2(x + 56.0 + i % 4 * 13.0, y - 5.0), SLATE, 3)
	for i in range(5):
		draw_rect(Rect2(294 + 26 * i, 221, 17, 22), CYAN if i < frame.capacity else INK)
		draw_rect(Rect2(588 + 26 * i, 221, 17, 22), LIGHT if i < frame.size else INK)

	sorter = INTAKE + Vector2(0.0, 5.0 * sin(t * 5.0))
	var piece_color := LIGHT
	if has_action and (moving or static_motion):
		var ink := CYAN if clear else RED
		var destination := gate + Vector2(0, 67)
		var reach := progress if clear else sin(progress * PI) * 0.62
		if moving:
			sorter = sorter.lerp(destination, maxf(0.05, reach))
			piece_color = ink
		var impact := INTAKE.lerp(destination, 0.28 + 0.72 * progress)
		draw_line(INTAKE, impact, ink, 5)
		for i in range(3):
			draw_arc(impact, 19.0 + i * 13.0 + progress * 24.0, 0.12, PI - 0.12, 20, ink, 4)
		if not clear:
			draw_line(impact + Vector2(-24, -24), impact + Vector2(24, 24), ink, 5)
			draw_line(impact + Vector2(24, -24), impact + Vector2(-24, 24), ink, 5)

	west_helper = Vector2(173, 255 + 5 * sin(t * 4.0))
	east_helper = Vector2(827, 255 + 6 * sin(t * 3.0 + 1.0))
	if frame.status != "playing":
		_finish(frame.status == "won", t)
	_piece(west_helper, CYAN, 0.78)
	_piece(east_helper, RED, 0.78)
	_piece(sorter, piece_color, 1.0)

func _piece(at: Vector2, color: Color, ratio: float) -> void:
	var bounds := Rect2(at - Vector2(37, 22) * ratio, Vector2(74, 44) * ratio)
	draw_rect(bounds, INK)
	draw_rect(bounds, color, false, 3)
	draw_circle(at + Vector2(0, -6) * ratio, 8.0 * ratio, color)
	draw_line(at + Vector2(-24, 10) * ratio, at + Vector2(24, 10) * ratio, color, 3)

func _finish(won: bool, t: float) -> void:
	var ink := MID if won else RED
	draw_rect(Rect2(0, 282, 1000, 135), Color("#4b4f32") if won else Color("#602d32"))
	for i in range(16):
		var x := 49.0 + i * 60.0
		var y := 328.0 + 9.0 * sin(i + t * 5.0)
		draw_line(Vector2(x, 312), Vector2(x + 39, 312), ink, 4)
		if won:
			draw_colored_polygon(PackedVector2Array([Vector2(x, 312), Vector2(x + 39, 312), Vector2(x + 19, y + 21)]), ink)
		else:
			draw_line(Vector2(x, y), Vector2(x + 31, y + 39), ink, 6)
			draw_line(Vector2(x + 31, y), Vector2(x, y + 39), ink, 6)
