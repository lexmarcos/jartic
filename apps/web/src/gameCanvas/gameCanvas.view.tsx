import './gameCanvas.css';

import {
  FaArrowRightLong,
  FaCircle,
  FaEraser,
  FaEyeDropper,
  FaFillDrip,
  FaPencil,
  FaPlay,
  FaRegCircle,
  FaRegSquare,
  FaRotateLeft,
  FaRotateRight,
  FaSlash,
  FaSprayCanSparkles,
  FaSquare,
  FaRegStar,
  FaTrashCan,
} from 'react-icons/fa6';

import { BrushLoop } from '../shared/components/brushLoop';
import { Countdown } from '../shared/components/countdown';
import { COLOR_PRESENTATION, colorLabel, colorToneLabel } from '../game/colors.catalog';
import { MAX_WIDTH, MIN_WIDTH, type GameCanvasViewProps } from './gameCanvas.types';

/** Preenchimento da trilha do slider, no mesmo padrão da tela de criar sala. */
function sliderFill(value: number, min: number, max: number): React.CSSProperties {
  const fill = ((value - min) / (max - min)) * 100;
  return { '--slider-fill': `${fill}%` } as React.CSSProperties;
}

/*
 * O Font Awesome 6 não tem triângulo — nem vazado nem cheio. `FaPlay` é um
 * triângulo sólido apontando para a direita; girado, serve para os dois, e a
 * versão vazada sai trocando o preenchimento por contorno no próprio SVG.
 */
const TRIANGLE_STYLE: React.CSSProperties = { transform: 'rotate(-90deg)' };
const TRIANGLE_OUTLINE_STYLE: React.CSSProperties = {
  ...TRIANGLE_STYLE,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 52,
  strokeLinejoin: 'round',
};

const TOOL_GLYPHS: Record<GameCanvasViewProps['tool'], React.ReactNode> = {
  pen: <FaPencil />,
  eraser: <FaEraser />,
  line: <FaSlash />,
  arrow: <FaArrowRightLong />,
  rectangle: <FaRegSquare />,
  rectangleFilled: <FaSquare />,
  circle: <FaRegCircle />,
  circleFilled: <FaCircle />,
  triangle: <FaPlay style={TRIANGLE_OUTLINE_STYLE} />,
  triangleFilled: <FaPlay style={TRIANGLE_STYLE} />,
  star: <FaRegStar />,
  spray: <FaSprayCanSparkles />,
  fill: <FaFillDrip />,
  eyedropper: <FaEyeDropper />,
};

function ToolGlyph({ tool }: { tool: GameCanvasViewProps['tool'] }) {
  return (
    <span className="game-canvas__glyph" aria-hidden="true">
      {TOOL_GLYPHS[tool]}
    </span>
  );
}

export function GameCanvasView(props: GameCanvasViewProps) {
  const isRoundResult = Boolean(props.roundResult || props.topicVote);
  const isColors = props.gameMode === 'colors';
  const resultWord = props.roundResult?.word ?? props.topicVote?.word ?? '';
  const resultHits = props.roundResult?.hits ?? props.topicVote?.hits ?? [];
  const paletteColor = props.colorRound?.allowedDrawingColor ?? null;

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

          <div
            className={`game-canvas__palette${
              isColors ? ' game-canvas__palette--restricted' : ''
            }`}
            role="group"
            aria-label={
              paletteColor
                ? `Cinco tons permitidos de ${colorLabel(paletteColor)}`
                : 'Cor do desenho'
            }
          >
            {props.palette.map((shade, index) => (
              <button
                key={shade}
                type="button"
                className={`game-canvas__swatch${
                  props.color === shade ? ' game-canvas__swatch--active' : ''
                }`}
                style={{ background: shade }}
                aria-label={
                  paletteColor ? colorToneLabel(paletteColor, index) : `Usar a cor ${shade}`
                }
                aria-pressed={props.color === shade}
                onClick={() => props.onSelectColor(shade)}
              />
            ))}
          </div>

          {!isColors ? (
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
          ) : null}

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

            {!isColors ? (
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
            ) : null}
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
              <span className="game-canvas__glyph" aria-hidden="true">
                <FaRotateLeft />
              </span>
            </button>
            <button
              type="button"
              className="game-canvas__action"
              aria-label="Refazer"
              title="Refazer"
              disabled={!props.canRedo}
              onClick={props.onRedo}
            >
              <span className="game-canvas__glyph" aria-hidden="true">
                <FaRotateRight />
              </span>
            </button>
            <button
              type="button"
              className="game-canvas__action game-canvas__action--clear"
              aria-label="Limpar o quadro"
              title="Limpar o quadro"
              onClick={props.onClear}
            >
              <span className="game-canvas__glyph" aria-hidden="true">
                <FaTrashCan />
              </span>
            </button>
          </div>
        </aside>
      ) : null}

      <section className="panel panel--tight game-canvas">
        <h2 className="panel__title panel__title--orange">
          <span>Quadro</span>
          <span className="badge">
            {isRoundResult
              ? 'Intervalo'
              : props.roundPhase === 'choosing'
                ? props.isDrawer
                  ? isColors
                    ? 'Escolha a cor-alvo'
                    : 'Escolha uma palavra'
                  : `${props.drawerName ?? 'O desenhista'} está escolhendo`
                : props.roundPhase === 'starting'
                  ? props.isDrawer
                    ? 'Prepare-se para desenhar'
                    : `${props.drawerName ?? 'O desenhista'} vai desenhar`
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

            {props.canDraw && isColors && props.colorRound ? (
              <div
                className="game-canvas__color-brief"
                aria-label={`Represente ${colorLabel(
                  props.colorRound.selectedTargetColor,
                )} usando somente tons de ${colorLabel(props.colorRound.allowedDrawingColor)}`}
              >
                <span className="game-canvas__color-brief-target">
                  <small>Represente</small>
                  <strong>{colorLabel(props.colorRound.selectedTargetColor)}</strong>
                </span>
                <span className="game-canvas__color-brief-arrow" aria-hidden="true">
                  usando
                </span>
                <span className="game-canvas__color-brief-palette">
                  <span
                    className="game-canvas__color-dot"
                    style={{
                      background:
                        COLOR_PRESENTATION[props.colorRound.allowedDrawingColor].preview,
                    }}
                    aria-hidden="true"
                  />
                  <span>
                    <small>Somente tons de</small>
                    <strong>{colorLabel(props.colorRound.allowedDrawingColor)}</strong>
                  </span>
                </span>
              </div>
            ) : props.canDraw && props.drawerWord ? (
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

            {props.hintDisplay && !isRoundResult && !isColors ? (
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

            {props.roundPhase === 'choosing' && !isRoundResult ? (
              <div className="game-canvas__choice-overlay">
                {props.isDrawer ? (
                  <div
                    className="game-canvas__choice-card"
                    role="group"
                    aria-label={isColors ? 'Escolha a cor-alvo' : 'Escolha uma palavra'}
                  >
                    <span className="game-canvas__choice-kicker">Sua vez de desenhar</span>
                    <BrushLoop className="game-canvas__choice-art" />
                    <h3>
                      {isColors ? 'Qual cor você quer representar?' : 'Escolha uma palavra'}
                    </h3>
                    {isColors && props.colorChoices ? (
                      <div className="game-canvas__color-choices">
                        {props.colorChoices.map((choice, index) => (
                          <button
                            key={choice}
                            type="button"
                            className="game-canvas__color-choice"
                            disabled={props.isSubmittingColorChoice}
                            aria-label={`Representar ${colorLabel(choice)}`}
                            onClick={() => props.onChooseTargetColor(index)}
                          >
                            <span
                              className="game-canvas__color-choice-sample"
                              style={{ background: COLOR_PRESENTATION[choice].preview }}
                              aria-hidden="true"
                            />
                            <strong>{colorLabel(choice)}</strong>
                            <span className="game-canvas__color-choice-mark" aria-hidden="true">
                              Escolher
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : props.wordChoices ? (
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
                    <small>
                      {props.isSubmittingColorChoice
                        ? 'Confirmando sua escolha...'
                        : 'Você tem 10 segundos.'}
                    </small>
                  </div>
                ) : (
                  <div
                    className="game-canvas__choice-card game-canvas__choice-card--waiting"
                    role="status"
                  >
                    <span className="game-canvas__choice-kicker">Próxima rodada</span>
                    <h3>{props.drawerName ?? 'O desenhista'} está escolhendo...</h3>
                    <p>
                      {isColors
                        ? 'As cores são secretas. Prepare o palpite!'
                        : 'As opções são secretas. Prepare o palpite!'}
                    </p>
                  </div>
                )}
              </div>
            ) : null}

            {props.roundPhase === 'starting' && !isRoundResult ? (
              <div className="game-canvas__choice-overlay">
                {props.isDrawer ? (
                  <div
                    className="game-canvas__choice-card game-canvas__preview-card"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="game-canvas__choice-kicker">Sua vez de desenhar</span>
                    <BrushLoop className="game-canvas__choice-art" />
                    <h3>Prepare-se para desenhar</h3>
                    <span className="game-canvas__preview-label">Seu desenho será</span>
                    <strong className="game-canvas__preview-word">
                      {props.drawerWord || 'Carregando sua palavra...'}
                    </strong>
                    <small>O quadro será liberado após 10 segundos.</small>
                  </div>
                ) : (
                  <div
                    className="game-canvas__choice-card game-canvas__choice-card--waiting"
                    role="status"
                  >
                    <span className="game-canvas__choice-kicker">Próxima rodada</span>
                    <h3>{props.drawerName ?? 'O desenhista'} vai desenhar</h3>
                    <p>O desenhista já recebeu a palavra. Prepare o palpite!</p>
                  </div>
                )}
              </div>
            ) : null}

            {isRoundResult ? (
              <div className="game-canvas__result" role="status" aria-live="polite">
                <div className="game-canvas__result-card">
                  <span className="game-canvas__result-kicker">Intervalo</span>
                  <span className="game-canvas__result-subtitle">
                    {props.roundResult?.targetColor ? 'A cor era:' : 'A resposta era:'}
                  </span>
                  <strong className="game-canvas__result-word">{resultWord}</strong>
                  {props.roundResult?.targetColor && props.roundResult.allowedDrawingColor ? (
                    <div
                      className="game-canvas__color-result"
                      aria-label={`Cor representada: ${colorLabel(
                        props.roundResult.targetColor,
                      )}. Cor usada no desenho: ${colorLabel(
                        props.roundResult.allowedDrawingColor,
                      )}.`}
                    >
                      <span>
                        <i
                          style={{
                            background:
                              COLOR_PRESENTATION[props.roundResult.targetColor].preview,
                          }}
                          aria-hidden="true"
                        />
                        <small>Cor representada</small>
                        <strong>{colorLabel(props.roundResult.targetColor)}</strong>
                      </span>
                      <span>
                        <i
                          style={{
                            background:
                              COLOR_PRESENTATION[props.roundResult.allowedDrawingColor].preview,
                          }}
                          aria-hidden="true"
                        />
                        <small>Paleta usada</small>
                        <strong>{colorLabel(props.roundResult.allowedDrawingColor)}</strong>
                      </span>
                    </div>
                  ) : null}
                  <span className="game-canvas__result-summary">
                    {resultHits.length > 0
                      ? `${resultHits.length} ${
                          resultHits.length === 1 ? 'jogador acertou' : 'jogadores acertaram'
                        }`
                      : 'Ninguém acertou desta vez'}
                  </span>

                  {props.topicVote ? (
                    <div className="game-canvas__vote">
                      <div className="game-canvas__vote-actions">
                        <button
                          type="button"
                          className="button button--danger"
                          disabled={props.hasRespondedToVote || props.isSubmittingVote}
                          onClick={props.onSubmitTopicVote}
                        >
                          Denunciar desenho por fugir do assunto
                        </button>
                      </div>
                      <small>
                        {props.hasRespondedToVote
                          ? 'Denúncia registrada.'
                          : props.isSubmittingVote
                            ? 'Registrando resposta...'
                            : `${props.topicVote.reportCount}/${props.topicVote.requiredReports} denúncias para maioria`}
                      </small>
                    </div>
                  ) : null}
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
