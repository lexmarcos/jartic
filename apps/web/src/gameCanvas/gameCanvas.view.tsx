import './gameCanvas.css';

import type { GameCanvasViewProps } from './gameCanvas.types';

export function GameCanvasView(props: GameCanvasViewProps) {
  return (
    <section className="panel panel--tight game-canvas">
      <h2 className="panel__title panel__title--orange">
        <span>Quadro</span>
        <span className="badge">
          {props.canDraw
            ? 'Você está desenhando!'
            : props.drawerName
              ? `${props.drawerName} está desenhando`
              : 'Aguardando a rodada'}
        </span>
      </h2>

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
      </div>

      {props.canDraw ? (
        <div className="game-canvas__tools">
          <div className="game-canvas__group" role="group" aria-label="Ferramenta">
            <button
              type="button"
              className={`button button--small${props.tool === 'pen' ? '' : ' button--ghost'}`}
              aria-pressed={props.tool === 'pen'}
              onClick={() => props.onSelectTool('pen')}
            >
              ✏️ Lápis
            </button>
            <button
              type="button"
              className={`button button--small${
                props.tool === 'eraser' ? '' : ' button--ghost'
              }`}
              aria-pressed={props.tool === 'eraser'}
              onClick={() => props.onSelectTool('eraser')}
            >
              🧽 Borracha
            </button>
          </div>

          <div className="game-canvas__group" role="group" aria-label="Cor do traço">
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

          <div className="game-canvas__group" role="group" aria-label="Espessura do traço">
            {props.widths.map((widthOption) => (
              <button
                key={widthOption.value}
                type="button"
                className={`game-canvas__width${
                  props.width === widthOption.value ? ' game-canvas__width--active' : ''
                }`}
                aria-label={`Espessura ${widthOption.value}`}
                aria-pressed={props.width === widthOption.value}
                onClick={() => props.onSelectWidth(widthOption.value)}
              >
                <span style={{ width: widthOption.dot, height: widthOption.dot }} />
              </button>
            ))}
          </div>

          <div className="game-canvas__group">
            <button
              type="button"
              className="button button--small button--ghost"
              disabled={!props.canUndo}
              onClick={props.onUndo}
            >
              ↶ Desfazer
            </button>
            <button
              type="button"
              className="button button--small button--ghost"
              disabled={!props.canRedo}
              onClick={props.onRedo}
            >
              Refazer ↷
            </button>
            <button
              type="button"
              className="button button--small button--danger"
              onClick={props.onClear}
            >
              Limpar
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
