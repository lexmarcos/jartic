import './createRoom.css';

import { SiteHeader } from '../shared/components/siteHeader';
import type { CreateRoomViewProps } from './createRoom.types';

export function CreateRoomView(props: CreateRoomViewProps) {
  return (
    <main className="shell stack">
      <SiteHeader linkToHome tagline="Monte a sua sala" />

      <form
        className="panel"
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit();
        }}
      >
        <h1 className="panel__title panel__title--orange">Criar sala</h1>

        <div className="create-room__hero field">
          <label className="field__label" htmlFor="create-theme">
            Qual será o tema dos desenhos?
          </label>
          <input
            id="create-theme"
            className="input create-room__theme"
            value={props.form.theme}
            maxLength={120}
            placeholder="Ex.: Bosses de Dark Souls 2"
            aria-invalid={props.errors.theme ? true : undefined}
            aria-describedby="create-theme-help"
            onChange={(event) => props.onFieldChange('theme', event.target.value)}
          />
          {props.errors.theme ? (
            <p className="field__error">{props.errors.theme}</p>
          ) : (
            <p className="field__hint" id="create-theme-help">
              A IA transforma o tema em palavras desenháveis. Vale ser específico.
            </p>
          )}

          <div className="create-room__suggestions">
            {props.themeSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="button button--small button--ghost"
                onClick={() => props.onPickSuggestion(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>

        <div className="create-room__grid">
          <div className="field">
            <label className="field__label" htmlFor="create-nickname">
              Seu apelido
            </label>
            <input
              id="create-nickname"
              className="input"
              value={props.form.nickname}
              maxLength={18}
              onChange={(event) => props.onFieldChange('nickname', event.target.value)}
            />
            {props.errors.nickname ? (
              <p className="field__error">{props.errors.nickname}</p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="create-max-players">
              Máximo de jogadores
            </label>
            <input
              id="create-max-players"
              className="input"
              type="number"
              min={2}
              max={12}
              value={props.form.maxPlayers}
              onChange={(event) =>
                props.onFieldChange('maxPlayers', Number(event.target.value))
              }
            />
            {props.errors.maxPlayers ? (
              <p className="field__error">{props.errors.maxPlayers}</p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="create-duration">
              Duração da rodada (s)
            </label>
            <input
              id="create-duration"
              className="input"
              type="number"
              min={30}
              max={180}
              step={5}
              value={props.form.roundDurationSeconds}
              onChange={(event) =>
                props.onFieldChange('roundDurationSeconds', Number(event.target.value))
              }
            />
            {props.errors.roundDurationSeconds ? (
              <p className="field__error">{props.errors.roundDurationSeconds}</p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="create-score-target">
              Meta de pontos
            </label>
            <input
              id="create-score-target"
              className="input"
              type="number"
              min={30}
              max={500}
              step={10}
              value={props.form.scoreTarget}
              onChange={(event) =>
                props.onFieldChange('scoreTarget', Number(event.target.value))
              }
            />
            {props.errors.scoreTarget ? (
              <p className="field__error">{props.errors.scoreTarget}</p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="create-language">
              Idioma das palavras
            </label>
            <select
              id="create-language"
              className="select"
              value={props.form.language}
              onChange={(event) =>
                props.onFieldChange('language', event.target.value as 'pt-BR' | 'en-US')
              }
            >
              <option value="pt-BR">Português (Brasil)</option>
              <option value="en-US">Inglês</option>
            </select>
          </div>
        </div>

        <div className="create-room__switches">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={props.form.isPublic}
              onChange={(event) => props.onFieldChange('isPublic', event.target.checked)}
            />
            Sala pública (aparece na lista da página inicial)
          </label>

          <label className="checkbox">
            <input
              type="checkbox"
              checked={props.form.allowJoinInProgress}
              onChange={(event) =>
                props.onFieldChange('allowJoinInProgress', event.target.checked)
              }
            />
            Permitir entrada com a partida em andamento
          </label>
        </div>

        {props.submitError ? (
          <p className="notice notice--error" role="alert">
            {props.submitError}
          </p>
        ) : null}

        <div className="row spread create-room__actions">
          <button
            type="button"
            className="button button--ghost"
            onClick={props.onCancel}
            disabled={props.isSubmitting}
          >
            Voltar
          </button>
          <button type="submit" className="button" disabled={props.isSubmitting}>
            {props.isSubmitting ? 'Criando...' : 'Criar sala'}
          </button>
        </div>
      </form>
    </main>
  );
}
