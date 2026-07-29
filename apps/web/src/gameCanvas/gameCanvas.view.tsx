import './gameCanvas.css';

import { Countdown } from '../shared/components/countdown';
import { Icon } from '../shared/components/icon';
import { MAX_WIDTH, MIN_WIDTH, type GameCanvasViewProps } from './gameCanvas.types';

/** Preenchimento da trilha do slider, no mesmo padrão da tela de criar sala. */
function sliderFill(value: number, min: number, max: number): React.CSSProperties {
  const fill = ((value - min) / (max - min)) * 100;
  return { '--slider-fill': `${fill}%` } as React.CSSProperties;
}

const STAR_POINTS = 'm10 2.6 2.3 4.9 5.2.7-3.8 3.7 1 5.3-4.7-2.6-4.7 2.6 1-5.3-3.8-3.7 5.2-.7Z';

function ToolGlyph({ tool }: { tool: GameCanvasViewProps['tool'] }) {
  if (tool === 'pen') return <Icon name="pencil" />;
  if (tool === 'eraser') return <Icon name="eraser" />;

  const paths: Record<
    Exclude<GameCanvasViewProps['tool'], 'pen' | 'eraser'>,
    React.ReactNode
  > = {
    fill: (
      <>
        <path d="m7 3 7 7-6 6-7-7 6-6Z" />
        <path d="m5 5 7 7" />
        <path d="M15 14c1.4 1.7 2 2.7 2 3.5a2 2 0 0 1-4 0c0-.8.6-1.8 2-3.5Z" />
      </>
    ),
    line: <path d="M3 17 17 3" />,
    arrow: (
      <>
        <path d="M3 17 16 4" />
        <path d="M9.5 4H16v6.5" />
      </>
    ),
    rectangle: <rect x="3" y="4" width="14" height="12" rx="1" />,
    rectangleFilled: (
      <rect className="game-canvas__glyph-fill" x="3" y="4" width="14" height="12" rx="1" />
    ),
    circle: <circle cx="10" cy="10" r="7" />,
    circleFilled: <circle className="game-canvas__glyph-fill" cx="10" cy="10" r="7" />,
    triangle: <path d="m10 3 8 14H2L10 3Z" />,
    triangleFilled: <path className="game-canvas__glyph-fill" d="m10 3 8 14H2L10 3Z" />,
    star: <path d={STAR_POINTS} />,
    spray: (
      <>
        <path d="M7 8h4v9H7z" />
        <path d="M8 8V4h2v4" />
        <path d="M14 4h.01M17 6h.01M14 8h.01M17 10h.01M14 12h.01" />
      </>
    ),
    eyedropper: (
      <>
        <path d="m4 16 7-7" />
        <path d="M3 17.2 3.6 15l8.6-8.6 1.9 1.9L5.5 16.9l-2.2.6Z" />
        <path d="m13 4 3 3" />
      </>
    ),
  };

  return (
    <span className="game-canvas__glyph" aria-hidden="true">
      <svg viewBox="0 0 20 20">{paths[tool]}</svg>
    </span>
  );
}

export function GameCanvasView(props: GameCanvasViewProps) {
  return (
    <div className="game-canvas-root">
      {props.canDraw ? (
        <aside className="game-canvas__tools" aria-label="Ferramentas de desenho">
          <div className="game-canvas__tool-grid" role="group" aria-label="Ferramenta">
            {props.tools.map((drawingTool) => (
              <button
                key={drawingTool.value}
                type="button"
                className={`game-canvas__tool${
                  props.tool === drawingTool.value ? ' game-canvas__tool--active' : ''
                }`}
                aria-label={drawingTool.label}
                aria-pressed={props.tool === drawingTool.value}
                title={drawingTool.label}
                onClick={() => props.onSelectTool(drawingTool.value)}
              >
                <ToolGlyph tool={drawingTool.value} />
              </button>
            ))}
          </div>

          <div className="game-canvas__palette" role="group" aria-label="Cor do desenho">
            {props.palette.map((paletteColor) => (
              <button
                key={paletteColor}
                type="button"
                className={`game-canvas__swatch${
                  props.color === paletteColor ? ' game-canvas__swatch--active' : ''
                }`}
                style={{ background: paletteColor }}
                aria-label={`Usar a cor ${paletteColor}`}
                aria-pressed={props.color === paletteColor}
                onClick={() => props.onSelectColor(paletteColor)}
              />
            ))}
          </div>

          <div className="game-canvas__color-row">
            <span
              className="game-canvas__color-current"
              style={{ background: props.color, opacity: props.opacity }}
              aria-hidden="true"
            />
            <label className="game-canvas__color-picker" title="Escolher outra cor">
              <span className="visually-hidden">Escolher outra cor</span>
              <input
                type="color"
                value={props.color}
                onChange={(event) => props.onSelectColor(event.target.value)}
              />
            </label>
          </div>

          <div className="game-canvas__sliders">
            <div className="game-canvas__slider-row">
              <label className="game-canvas__slider-label" htmlFor="canvas-width">
                Espessura
                {/* O próprio range já anuncia o valor: o número aqui é só visual. */}
                <output htmlFor="canvas-width" aria-hidden="true">
                  {props.width}
                </output>
              </label>
              <input
                id="canvas-width"
                className="slider slider--compact"
                type="range"
                min={MIN_WIDTH}
                max={MAX_WIDTH}
                step={1}
                value={props.width}
                style={sliderFill(props.width, MIN_WIDTH, MAX_WIDTH)}
                onChange={(event) => props.onSelectWidth(Number(event.target.value))}
              />
            </div>

            <div className="game-canvas__slider-row">
              <label className="game-canvas__slider-label" htmlFor="canvas-opacity">
                Opacidade
                <output htmlFor="canvas-opacity" aria-hidden="true">
                  {Math.round(props.opacity * 100)}%
                </output>
              </label>
              <input
                id="canvas-opacity"
                className="slider slider--compact"
                type="range"
                min={10}
                max={100}
                step={5}
                value={Math.round(props.opacity * 100)}
                style={sliderFill(props.opacity * 100, 10, 100)}
                onChange={(event) => props.onSelectOpacity(Number(event.target.value) / 100)}
              />
            </div>
          </div>

          <div className="game-canvas__actions">
            <button
              type="button"
              className="game-canvas__action"
              aria-label="Desfazer"
              title="Desfazer"
              disabled={!props.canUndo}
              onClick={props.onUndo}
            >
              ↶
            </button>
            <button
              type="button"
              className="game-canvas__action"
              aria-label="Refazer"
              title="Refazer"
              disabled={!props.canRedo}
              onClick={props.onRedo}
            >
              ↷
            </button>
            <button
              type="button"
              className="game-canvas__action game-canvas__action--clear"
              aria-label="Limpar o quadro"
              title="Limpar o quadro"
              onClick={props.onClear}
            >
              <span className="game-canvas__glyph" aria-hidden="true">
                <svg viewBox="0 0 20 20">
                  <path d="M4 6h12" />
                  <path d="M8 6V4h4v2" />
                  <path d="M5.5 6 6.5 17h7l1-11" />
                </svg>
              </span>
            </button>
          </div>
        </aside>
      ) : null}

      <section className="panel panel--tight game-canvas">
        <h2 className="panel__title panel__title--orange">
          <span>Quadro</span>
          <span className="badge">
            {props.roundResult
              ? 'Intervalo'
              : props.roundPhase === 'choosing'
                ? props.isDrawer
                  ? 'Escolha uma palavra'
                  : `${props.drawerName ?? 'O desenhista'} está escolhendo`
                : props.canDraw
                  ? 'Você está desenhando!'
                  : props.drawerName
                    ? `${props.drawerName} está desenhando`
                    : 'Aguardando a rodada'}
          </span>
        </h2>

        <div className="game-canvas__workspace">
          <div className="game-canvas__surface" ref={props.containerRef}>
            <canvas
              ref={props.canvasRef}
              className={`game-canvas__canvas${props.canDraw ? ' game-canvas__canvas--live' : ''}`}
              aria-label="Quadro de desenho compartilhado"
              role="img"
              onPointerDown={props.onPointerDown}
              onPointerMove={props.onPointerMove}
              onPointerUp={props.onPointerUp}
              onPointerCancel={props.onPointerUp}
              onPointerLeave={props.onPointerUp}
            />

            {props.canDraw && props.drawerWord ? (
              <div
                className="game-canvas__word-peek"
                aria-label={`Sua palavra: ${props.drawerWord}`}
              >
                <div className="game-canvas__word-copy" tabIndex={0}>
                  <span>Sua palavra</span>
                  <strong>{props.drawerWord}</strong>
                </div>
                <button
                  type="button"
                  className="game-canvas__hint-button"
                  disabled={!props.canRequestHint}
                  onClick={props.onRequestHint}
                >
                  Dica (-1 pt)
                </button>
                <span className="game-canvas__hint-count">
                  {props.hintsUsed}/{props.maxHints}
                </span>
              </div>
            ) : null}

            {props.hintDisplay && !props.roundResult ? (
              <div
                className={`game-canvas__hint${
                  props.canDraw ? ' game-canvas__hint--with-word' : ''
                }`}
                role="status"
                aria-live="polite"
              >
                <span>Dica</span>
                <strong>{props.hintDisplay}</strong>
              </div>
            ) : null}

            {props.roundPhase === 'choosing' && !props.roundResult ? (
              <div className="game-canvas__choice-overlay">
                {props.isDrawer ? (
                  <div
                    className="game-canvas__choice-card"
                    role="group"
                    aria-label="Escolha uma palavra"
                  >
                    <span className="game-canvas__choice-kicker">Sua vez de desenhar</span>
                    <h3>Escolha uma palavra</h3>
                    {props.wordChoices ? (
                      <div className="game-canvas__choices">
                        {props.wordChoices.map((choice, index) => (
                          <button
                            key={choice}
                            type="button"
                            className="game-canvas__choice"
                            onClick={() => props.onChooseWord(index)}
                          >
                            {choice}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p role="status">Carregando suas opções...</p>
                    )}
                    <small>Você tem 10 segundos.</small>
                  </div>
                ) : (
                  <div
                    className="game-canvas__choice-card game-canvas__choice-card--waiting"
                    role="status"
                  >
                    <span className="game-canvas__choice-kicker">Próxima rodada</span>
                    <h3>{props.drawerName ?? 'O desenhista'} está escolhendo...</h3>
                    <p>As opções são secretas. Prepare o palpite!</p>
                  </div>
                )}
              </div>
            ) : null}

            {props.roundResult ? (
              <div className="game-canvas__result" role="status" aria-live="polite">
                <div className="game-canvas__result-card">
                  <span className="game-canvas__result-kicker">Intervalo</span>
                  <span className="game-canvas__result-subtitle">A resposta era:</span>
                  <strong className="game-canvas__result-word">{props.roundResult.word}</strong>
                  <span className="game-canvas__result-summary">
                    {props.roundResult.hits.length > 0
                      ? `${props.roundResult.hits.length} ${
                          props.roundResult.hits.length === 1
                            ? 'jogador acertou'
                            : 'jogadores acertaram'
                        }`
                      : 'Ninguém acertou desta vez'}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {props.timerEndsAt !== null ? (
            <div className="game-canvas__timer" aria-label="Tempo restante">
              <Countdown
                endsAt={props.timerEndsAt}
                serverOffsetMs={props.serverOffsetMs}
                totalSeconds={props.timerTotalSeconds}
              />
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
