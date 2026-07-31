import './createRoom.css';

import { SiteHeader } from '../shared/components/siteHeader';
import type { CreateRoomViewProps } from './createRoom.types';

type SliderProps = {
  id: string;
  label: string;
  value: number;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  hint: string;
  error?: string;
  onChange: (value: number) => void;
};

/**
 * Controle de ajuste da partida. O valor fica sempre visível: quem monta a
 * sala precisa ler "90s", não contar entradas de um spinner.
 */
function Slider(props: SliderProps) {
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100;
  const hintId = `${props.id}-hint`;

  return (
    <div className="setting">
      <div className="setting__head">
        <label className="field__label" htmlFor={props.id}>
          {props.label}
        </label>
        {/* O próprio range já anuncia o valor: o número aqui é só visual. */}
        <output className="setting__value" htmlFor={props.id} aria-hidden="true">
          {props.valueLabel}
        </output>
      </div>

      <input
        id={props.id}
        className="slider"
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        style={{ '--slider-fill': `${fill}%` } as React.CSSProperties}
        aria-describedby={hintId}
        onChange={(event) => props.onChange(Number(event.target.value))}
      />

      {props.error ? (
        <p className="field__error">{props.error}</p>
      ) : (
        <p className="field__hint" id={hintId}>
          {props.hint}
        </p>
      )}
    </div>
  );
}

export function CreateRoomView(props: CreateRoomViewProps) {
  const isColorsMode = props.form.gameMode === 'colors';

  return (
    <main className="shell stack">
      <SiteHeader
        linkToHome
        tagline={
          isColorsMode
            ? 'O assunto é Cores — ajuste a partida'
            : 'Escolha o tema e ajuste a partida'
        }
      />

      <form
        className="stack create-room"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit();
        }}
      >
        <section className="panel panel--primary reveal reveal--1">
          <h1 className="panel__title panel__title--orange">O assunto da sala</h1>

          {isColorsMode ? (
            <div className="notice notice--info create-room__fixed-theme" role="status">
              <strong>Cores</strong>
              <span>
                Não é necessário escolher um assunto: neste modo, a resposta de cada rodada
                será uma cor.
              </span>
            </div>
          ) : (
            <>
              <div className="field">
                <label className="field__label" htmlFor="create-theme">
                  Sobre o que a galera vai desenhar?
                </label>
                <input
                  id="create-theme"
                  className="input input--lg"
                  value={props.form.theme}
                  maxLength={120}
                  autoFocus
                  placeholder="Ex.: Bosses de Dark Souls 2"
                  aria-invalid={props.errors.theme ? true : undefined}
                  aria-describedby={
                    props.errors.theme ? 'create-theme-error' : 'create-theme-help'
                  }
                  onChange={(event) => props.onFieldChange('theme', event.target.value)}
                />
                {props.errors.theme ? (
                  <p className="field__error" id="create-theme-error">
                    {props.errors.theme}
                  </p>
                ) : (
                  <p className="field__hint" id="create-theme-help">
                    Quanto mais específico, mais engraçadas as palavras. Vale de bosses de
                    Dark Souls 2 a objetos de cozinha.
                  </p>
                )}
              </div>

              <div className="create-room__suggestions">
                <p className="create-room__suggestions-label">
                  Sem ideia? Pegue uma destas:
                </p>
                <ul className="create-room__chips">
                  {props.themeSuggestions.map((suggestion) => (
                    <li key={suggestion}>
                      <button
                        type="button"
                        className="chip"
                        aria-pressed={props.form.theme === suggestion}
                        onClick={() => props.onPickSuggestion(suggestion)}
                      >
                        {suggestion}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </section>

        <section className="panel reveal reveal--2">
          <h2 className="panel__title">Ajustes da partida</h2>

          <fieldset className="segmented create-room__mode">
            <legend className="field__label">Modo de jogo</legend>
            <div className="segmented__options">
              {(
                [
                  {
                    value: 'classic',
                    label: 'Clássico',
                    description: 'A IA prepara duas opções secretas por rodada.',
                  },
                  {
                    value: 'custom',
                    label: 'Custom',
                    description: 'Cada pessoa cadastra as próprias palavras.',
                  },
                  {
                    value: 'colors',
                    label: 'Cores',
                    description: 'Represente uma cor usando outra paleta.',
                  },
                ] as const
              ).map((option) => (
                <label className="segmented__option" key={option.value}>
                  <input
                    type="radio"
                    name="create-game-mode"
                    value={option.value}
                    checked={props.form.gameMode === option.value}
                    onChange={() => props.onFieldChange('gameMode', option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
            <p className="field__hint create-room__mode-hint">
              {props.form.gameMode === 'classic'
                ? 'A IA prepara duas opções secretas por rodada.'
                : props.form.gameMode === 'custom'
                  ? 'Cada pessoa cadastra e desenha somente as próprias palavras.'
                  : 'Escolha uma cor-alvo e represente-a usando cinco tons de outra cor.'}
            </p>
          </fieldset>

          <div className="field create-room__nickname">
            <label className="field__label" htmlFor="create-nickname">
              Seu apelido
            </label>
            <input
              id="create-nickname"
              className="input"
              value={props.form.nickname}
              maxLength={18}
              autoFocus={isColorsMode}
              autoComplete="nickname"
              aria-invalid={props.errors.nickname ? true : undefined}
              aria-describedby={
                props.errors.nickname ? 'create-nickname-error' : 'create-nickname-help'
              }
              onChange={(event) => props.onFieldChange('nickname', event.target.value)}
            />
            {props.errors.nickname ? (
              <p className="field__error" id="create-nickname-error">
                {props.errors.nickname}
              </p>
            ) : (
              <p className="field__hint" id="create-nickname-help">
                {props.roomNamePreview
                  ? `A sala vai aparecer como “${props.roomNamePreview}”.`
                  : 'O nome da sala vem do seu apelido.'}
              </p>
            )}
          </div>

          <div className="create-room__settings">
            <Slider
              id="create-max-players"
              label="Máximo de jogadores"
              value={props.form.maxPlayers}
              valueLabel={`${props.form.maxPlayers}`}
              min={2}
              max={12}
              step={1}
              hint="De 2 a 12 pessoas na sala."
              error={props.errors.maxPlayers}
              onChange={(value) => props.onFieldChange('maxPlayers', value)}
            />

            <Slider
              id="create-duration"
              label="Duração da rodada"
              value={props.form.roundDurationSeconds}
              valueLabel={`${props.form.roundDurationSeconds}s`}
              min={30}
              max={180}
              step={5}
              hint="Tempo que o desenhista tem por palavra."
              error={props.errors.roundDurationSeconds}
              onChange={(value) => props.onFieldChange('roundDurationSeconds', value)}
            />

            {props.form.gameMode === 'custom' ? (
              <Slider
                id="create-max-words"
                label="Máximo de palavras por jogador"
                value={props.form.maxWordsPerPlayer}
                valueLabel={`${props.form.maxWordsPerPlayer}`}
                min={1}
                max={10}
                step={1}
                hint="Cada pessoa pode cadastrar menos, inclusive nenhuma."
                error={props.errors.maxWordsPerPlayer}
                onChange={(value) => props.onFieldChange('maxWordsPerPlayer', value)}
              />
            ) : null}

            <Slider
              id="create-score-target"
              label={
                props.form.gameMode === 'custom'
                  ? 'Pontuação máxima da partida'
                  : 'Meta de pontos'
              }
              value={props.form.scoreTarget}
              valueLabel={`${props.form.scoreTarget}`}
              min={30}
              max={500}
              step={10}
              hint="A partida acaba quando alguém chega lá."
              error={props.errors.scoreTarget}
              onChange={(value) => props.onFieldChange('scoreTarget', value)}
            />
          </div>

          {props.form.gameMode === 'classic' ? (
            <fieldset className="segmented">
              <legend className="field__label">Idioma das palavras</legend>
              <div className="segmented__options">
                {(
                  [
                    { value: 'pt-BR', label: 'Português' },
                    { value: 'en-US', label: 'Inglês' },
                  ] as const
                ).map((option) => (
                  <label className="segmented__option" key={option.value}>
                    <input
                      type="radio"
                      name="create-language"
                      value={option.value}
                      checked={props.form.language === option.value}
                      onChange={() => props.onFieldChange('language', option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <div className="create-room__switches">
            <label className="switch">
              <input
                className="switch__box"
                type="checkbox"
                checked={props.form.isPublic}
                onChange={(event) => props.onFieldChange('isPublic', event.target.checked)}
              />
              <span className="switch__text">
                <span className="switch__title">Sala pública</span>
                <span className="switch__hint">Aparece na lista da página inicial.</span>
              </span>
            </label>

            <label className="switch">
              <input
                className="switch__box"
                type="checkbox"
                checked={props.form.allowJoinInProgress}
                onChange={(event) =>
                  props.onFieldChange('allowJoinInProgress', event.target.checked)
                }
              />
              <span className="switch__text">
                <span className="switch__title">Entrada com a partida rolando</span>
                <span className="switch__hint">
                  Quem chegar atrasado entra na rodada seguinte.
                </span>
              </span>
            </label>
          </div>
        </section>

        {props.submitError ? (
          <p className="notice notice--error" role="alert">
            {props.submitError}
          </p>
        ) : null}

        <div className="create-room__actions reveal reveal--3">
          <button
            type="button"
            className="button button--ghost"
            onClick={props.onCancel}
            disabled={props.isSubmitting}
          >
            Voltar
          </button>
          <button
            type="submit"
            className="button button--lg create-room__submit"
            disabled={props.isSubmitting}
          >
            {props.isSubmitting ? 'Criando a sala...' : 'Criar sala'}
          </button>
        </div>
      </form>
    </main>
  );
}
