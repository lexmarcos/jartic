use std::time::Duration;

use crate::models::room::{DrawTool, Point, Stroke};

pub const MAX_POINTS_PER_EVENT: usize = 256;
pub const MAX_STROKES_PER_ROUND: usize = 4_000;
pub const MAX_POINTS_PER_ROUND: usize = 250_000;
pub const MIN_STROKE_WIDTH: f32 = 1.0;
pub const MAX_STROKE_WIDTH: f32 = 72.0;
pub const MAX_STROKE_ID_LENGTH: usize = 64;
pub const DRAW_EVENTS_PER_WINDOW: u32 = 120;
pub const DRAW_WINDOW: Duration = Duration::from_secs(1);

#[derive(Debug, PartialEq, Eq)]
pub enum DrawRejection {
    TooManyPoints,
    EmptyStroke,
    InvalidColor,
    InvalidWidth,
    InvalidStrokeId,
    OutOfBounds,
    RoundBudgetExceeded,
}

impl DrawRejection {
    pub fn code(&self) -> &'static str {
        match self {
            DrawRejection::TooManyPoints => "draw_too_many_points",
            DrawRejection::EmptyStroke => "draw_empty_stroke",
            DrawRejection::InvalidColor => "draw_invalid_color",
            DrawRejection::InvalidWidth => "draw_invalid_width",
            DrawRejection::InvalidStrokeId => "draw_invalid_stroke_id",
            DrawRejection::OutOfBounds => "draw_out_of_bounds",
            DrawRejection::RoundBudgetExceeded => "draw_budget_exceeded",
        }
    }

    pub fn message(&self) -> &'static str {
        match self {
            DrawRejection::RoundBudgetExceeded => "O desenho desta rodada atingiu o limite.",
            _ => "Comando de desenho inválido.",
        }
    }
}

/// Aceita cores hexadecimais `#rrggbb` ou `#rrggbbaa` — o canal alfa carrega a
/// opacidade escolhida na barra de ferramentas.
fn is_valid_color(color: &str) -> bool {
    let bytes = color.as_bytes();
    (bytes.len() == 7 || bytes.len() == 9)
        && bytes[0] == b'#'
        && color[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// Valida um lote de pontos vindo do desenhista e devolve os pontos já
/// limitados ao intervalo `0..=1`.
pub fn validate_chunk(
    stroke_id: &str,
    color: &str,
    width: f32,
    points: &[Point],
) -> Result<Vec<Point>, DrawRejection> {
    if stroke_id.is_empty() || stroke_id.len() > MAX_STROKE_ID_LENGTH {
        return Err(DrawRejection::InvalidStrokeId);
    }
    if points.is_empty() {
        return Err(DrawRejection::EmptyStroke);
    }
    if points.len() > MAX_POINTS_PER_EVENT {
        return Err(DrawRejection::TooManyPoints);
    }
    if !is_valid_color(color) {
        return Err(DrawRejection::InvalidColor);
    }
    if !width.is_finite() || !(MIN_STROKE_WIDTH..=MAX_STROKE_WIDTH).contains(&width) {
        return Err(DrawRejection::InvalidWidth);
    }
    if points
        .iter()
        .any(|point| !point.x.is_finite() || !point.y.is_finite())
    {
        return Err(DrawRejection::OutOfBounds);
    }

    Ok(points
        .iter()
        .map(|point| Point {
            x: point.x.clamp(0.0, 1.0),
            y: point.y.clamp(0.0, 1.0),
        })
        .collect())
}

/// Anexa o lote ao snapshot da rodada, criando o traço quando necessário.
pub fn append_chunk(
    strokes: &mut Vec<Stroke>,
    total_points: &mut usize,
    stroke_id: &str,
    color: &str,
    width: f32,
    tool: DrawTool,
    points: Vec<Point>,
) -> Result<(), DrawRejection> {
    if *total_points + points.len() > MAX_POINTS_PER_ROUND {
        return Err(DrawRejection::RoundBudgetExceeded);
    }

    *total_points += points.len();

    if let Some(existing) = strokes
        .iter_mut()
        .find(|stroke| stroke.stroke_id == stroke_id)
    {
        existing.points.extend(points);
        return Ok(());
    }

    if strokes.len() >= MAX_STROKES_PER_ROUND {
        return Err(DrawRejection::RoundBudgetExceeded);
    }

    strokes.push(Stroke {
        stroke_id: stroke_id.to_string(),
        color: color.to_string(),
        width,
        tool,
        points,
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn point(x: f32, y: f32) -> Point {
        Point { x, y }
    }

    #[test]
    fn clamps_points_into_normalized_space() {
        let points = validate_chunk("s1", "#ff0000", 4.0, &[point(-1.0, 2.0)]).expect("válido");
        assert_eq!(points[0].x, 0.0);
        assert_eq!(points[0].y, 1.0);
    }

    #[test]
    fn rejects_bad_payloads() {
        assert_eq!(
            validate_chunk("s1", "vermelho", 4.0, &[point(0.1, 0.1)]),
            Err(DrawRejection::InvalidColor)
        );
        assert_eq!(
            validate_chunk("s1", "#ff0000", 999.0, &[point(0.1, 0.1)]),
            Err(DrawRejection::InvalidWidth)
        );
        assert_eq!(
            validate_chunk("s1", "#ff0000", 4.0, &[]),
            Err(DrawRejection::EmptyStroke)
        );
        assert_eq!(
            validate_chunk("", "#ff0000", 4.0, &[point(0.1, 0.1)]),
            Err(DrawRejection::InvalidStrokeId)
        );

        let too_many: Vec<Point> = (0..MAX_POINTS_PER_EVENT + 1)
            .map(|_| point(0.5, 0.5))
            .collect();
        assert_eq!(
            validate_chunk("s1", "#ff0000", 4.0, &too_many),
            Err(DrawRejection::TooManyPoints)
        );
    }

    #[test]
    fn appends_chunks_to_the_same_stroke() {
        let mut strokes = Vec::new();
        let mut total = 0usize;

        append_chunk(
            &mut strokes,
            &mut total,
            "s1",
            "#000000",
            4.0,
            DrawTool::Pen,
            vec![point(0.0, 0.0)],
        )
        .expect("primeiro lote");
        append_chunk(
            &mut strokes,
            &mut total,
            "s1",
            "#000000",
            4.0,
            DrawTool::Pen,
            vec![point(0.5, 0.5)],
        )
        .expect("segundo lote");

        assert_eq!(strokes.len(), 1);
        assert_eq!(strokes[0].points.len(), 2);
        assert_eq!(total, 2);
    }

    #[test]
    fn enforces_round_point_budget() {
        let mut strokes = Vec::new();
        let mut total = MAX_POINTS_PER_ROUND;
        let result = append_chunk(
            &mut strokes,
            &mut total,
            "s1",
            "#000000",
            4.0,
            DrawTool::Pen,
            vec![point(0.1, 0.1)],
        );
        assert_eq!(result, Err(DrawRejection::RoundBudgetExceeded));
    }
}
