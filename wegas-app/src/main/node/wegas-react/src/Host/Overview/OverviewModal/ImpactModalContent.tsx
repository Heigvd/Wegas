import { css, cx } from '@emotion/css';
import JSONForm from 'jsoninput';
import * as React from 'react';
import { IPlayer } from 'wegas-ts-api';
import { globals } from '../../../Components/Hooks/sandbox';
import { Button } from '../../../Components/Inputs/Buttons/Button';
import { schemaProps } from '../../../Components/PageComponents/tools/schemaProps';
import { TabLayout } from '../../../Components/TabLayout/TabLayout';
import { themeVar, trainerTheme } from '../../../Components/Theme/ThemeVars';
import {
  autoMargin,
  autoScroll,
  expandBoth,
  expandHeight,
  flex,
  flexColumn,
  flexDistribute,
  flexRow,
  grow,
  textCenter,
} from '../../../css/classes';
import { asyncRunLoadedScript } from '../../../store/slices/variableInstances';
import { selectCurrentGame } from '../../../store/slices/game';
import { parseEvent } from '../../../Editor/Components/EntityEditor';
import { ReparentableRoot } from '../../../Editor/Components/Reparentable';
import { IconComp } from '../../../Editor/Components/Views/FontAwesome';
import { wwarn } from '../../../Helper/wegaslog';
import { tabsLineStyle } from '../../HostLayout';
import { ActionItem } from '../Overview';
import { OverviewTab, overviewTabStyle } from '../OverviewTab';
import { modalButtonsContainer } from './OverviewModal';

const subTitleStyle: string = css({
  marginBlock: '12px',
  fontSize: 'medium',
});

const smartLabels: string = css({
  label: {
    fontSize: '14px',
    fontWeight: 'normal',
    margin: 0,
  },
});

const advancedImpactModalStyle: string = css({
  width: '700px',
  height: '400px',
  maxHeight: '100%',
  overflow: 'auto',
  '.wegas-tree-variable-select__search-container': {
    fontSize: '14px',
    width: '600px',
    minHeight: '4em',
    maxHeight: '12em',
  },
});

const jsonFormStyle: string = css({
  '>div': {
    margin: '0',
  },
});

const errorMessageContainerStyle = css({
  maxWidth: '300px',
  margin: 'auto',
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  textAlign: 'center',
  height: 'auto',
  color: themeVar.colors.ErrorColor,
});

const successOverlayStyle = css({
  position: 'absolute',
  inset: 0,
  zIndex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: themeVar.dimensions.BorderRadius,
  backgroundColor: `color-mix(in srgb, ${themeVar.colors.BackgroundColor} 85%, transparent)`,
  color: trainerTheme.values.colors['Primary color'],
  fontSize: '96px',
});

type ImpactResult =
  | { status: 'success' }
  | { status: 'error'; messages: string[] }
  // Applied to some teams/scripts only: applying again would duplicate it
  | { status: 'partial'; messages: string[] };

interface ImpactScript {
  script: string;
  payload?: UnknownValuesObject;
}

/**
 * Runs the scripts one after the other for a single team.
 * Returns the error messages raised by the server and the number of scripts
 * that were successfully applied
 */
async function runTeamImpact(
  scripts: ImpactScript[],
  player: Readonly<IPlayer> | undefined,
  team: STeam | undefined,
): Promise<{ errors: string[]; applied: number }> {
  // Without a player, the server would run the script on the current (trainer) player
  if (player == null) {
    return {
      errors: [`No player in team "${team?.getName() ?? ''}"`],
      applied: 0,
    };
  }
  const errors: string[] = [];
  let applied = 0;
  for (const { script, payload } of scripts) {
    try {
      const response = await asyncRunLoadedScript(
        selectCurrentGame().id!,
        script,
        player,
        undefined,
        payload != null ? { team: team?.getEntity(), payload } : undefined,
      );
      if (response.events.length > 0) {
        const exceptionEvent: WegasEvent = {
          ...response.events[0],
          timestamp: new Date().getTime(),
          unread: true,
        };
        errors.push(parseEvent(exceptionEvent).message);
      } else {
        applied++;
      }
    } catch (e) {
      wwarn(e);
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { errors, applied };
}

/**
 * Builds a feedback stating explicitly which teams received the impact and which did not
 */
function buildFeedback(
  targets: [Readonly<IPlayer> | undefined, STeam | undefined][],
  results: { errors: string[]; applied: number }[],
  nbScripts: number,
  multipleTeams: boolean,
): string[] {
  const teamName = (t: STeam | undefined) => `"${t?.getName() ?? ''}"`;
  const errorsOf = (errors: string[]) => {
    const msgs = errors.filter(m => m.trim().length > 0);
    return msgs.length > 0 ? msgs.join(' / ') : 'unknown error';
  };

  if (!multipleTeams) {
    const { errors, applied } = results[0];
    const messages = [`Impact failed: ${errorsOf(errors)}`];
    if (applied > 0) {
      messages.push(
        `${applied} / ${nbScripts} impacts were applied anyway, check the team before applying again`,
      );
    }
    return messages;
  }

  const fullyApplied: string[] = [];
  const partiallyApplied: string[] = [];
  const notApplied: string[] = [];
  targets.forEach(([, t], i) => {
    const { errors, applied } = results[i];
    if (errors.length === 0) {
      fullyApplied.push(teamName(t));
    } else if (applied > 0) {
      partiallyApplied.push(
        `${teamName(t)} (${applied} / ${nbScripts} applied): ${errorsOf(
          errors,
        )}`,
      );
    } else {
      notApplied.push(`${teamName(t)}: ${errorsOf(errors)}`);
    }
  });

  const messages: string[] = [];
  if (fullyApplied.length > 0) {
    messages.push(`Impact applied to: ${fullyApplied.join(', ')}`);
  }
  if (partiallyApplied.length > 0) {
    messages.push('Impact partially applied to:', ...partiallyApplied);
  }
  if (notApplied.length > 0) {
    messages.push('Impact NOT applied to:', ...notApplied);
  }
  return messages;
}

/**
 * Validates the forms, then runs the impact on every targeted team and
 * exposes the result once all teams are done
 */
function useImpactRunner(
  team: STeam | STeam[] | undefined,
  onExit: () => void,
  refreshOverview: () => void,
) {
  const [running, setRunning] = React.useState<boolean>(false);
  const [result, setResult] = React.useState<ImpactResult>();

  const player = Array.isArray(team)
    ? team.map(t => t?.getPlayers()[0]?.getEntity())
    : team?.getPlayers()[0]?.getEntity();

  // Avoid rerenders
  const onExitRef = React.useRef(onExit);
  onExitRef.current = onExit;

  React.useEffect(() => {
    if (result == null) {
      return;
    }
    // A partial result stays displayed (and blocks Apply) until the modal is closed
    if (result.status === 'partial') {
      return;
    }
    // Close the modal after a success, hide the errors otherwise
    const timeout =
      result.status === 'success'
        ? setTimeout(() => onExitRef.current(), 2000)
        : setTimeout(() => setResult(undefined), 5000);
    return () => clearTimeout(timeout);
  }, [result]);

  const apply = React.useCallback(
    (forms: (JSONForm | null)[], scripts: ImpactScript[]) => {
      const nbInvalid = forms.reduce(
        (acc, form) => acc + (form?.validate().length ?? 0),
        0,
      );
      if (nbInvalid > 0) {
        setResult({
          status: 'error',
          messages: ['Some values are invalid, impact not applied'],
        });
        return;
      }

      const targets: [Readonly<IPlayer> | undefined, STeam | undefined][] =
        Array.isArray(team) && Array.isArray(player)
          ? // When targeting all teams, skip the empty ones
            team
              .map((t, i): [Readonly<IPlayer> | undefined, STeam] => [
                player[i],
                t,
              ])
              .filter(([p]) => p != null)
          : !Array.isArray(team) && !Array.isArray(player)
          ? [[player, team]]
          : [];

      if (targets.length === 0) {
        setResult({
          status: 'error',
          messages: ['No team with players, impact not applied'],
        });
        return;
      }

      setResult(undefined);
      setRunning(true);
      Promise.all(targets.map(([p, t]) => runTeamImpact(scripts, p, t))).then(
        teamResults => {
          setRunning(false);
          refreshOverview();
          if (teamResults.every(r => r.errors.length === 0)) {
            setResult({ status: 'success' });
            return;
          }
          const messages = buildFeedback(
            targets,
            teamResults,
            scripts.length,
            Array.isArray(team),
          );
          // If something was applied, applying again would apply it twice
          const somethingApplied = teamResults.some(r => r.applied > 0);
          setResult({
            status: somethingApplied ? 'partial' : 'error',
            messages,
          });
        },
      );
    },
    [team, player, refreshOverview],
  );

  const applyDisabled =
    player == null || running || result?.status === 'partial';
  const applyTooltip =
    player == null
      ? 'No player in this team'
      : result?.status === 'partial'
      ? 'Impact partially applied, close the window before applying again'
      : 'Apply impact';

  return { running, result, apply, applyDisabled, applyTooltip };
}

interface ImpactModalComputedContentProps {
  team: STeam | STeam[] | undefined;
  actions: { doFn: string; schemaFn: string }[];
  onExit: () => void;
  refreshOverview: () => void;
}

export function ImpactModalComputedContent({
  team,
  onExit,
  actions,
  refreshOverview,
}: ImpactModalComputedContentProps) {
  const [payloads, setPayloads] = React.useState<UnknownValuesObject[]>([]);
  const forms = React.useRef<(JSONForm | null)[]>([]);

  const { result, apply, applyDisabled, applyTooltip } = useImpactRunner(
    team,
    onExit,
    refreshOverview,
  );

  return (
    <div className={cx(flex, flexColumn, expandBoth)}>
      {result?.status === 'success' && <SuccessOverlay />}
      <div className={cx(flex, flexColumn, grow, autoScroll)}>
        {actions.map(({ schemaFn }, index) => {
          const schema = globals.Function(`return (${schemaFn})()`)();
          return (
            <div
              key={JSON.stringify(schemaFn) + index}
              className={cx(flex, flexColumn, expandHeight)}
            >
              <h3 className={subTitleStyle}>{schema.description}</h3>
              <div className={cx(autoScroll, jsonFormStyle, smartLabels)}>
                <JSONForm
                  ref={form => {
                    forms.current[index] = form;
                  }}
                  value={payloads[index] || {}}
                  schema={schema}
                  onChange={values =>
                    setPayloads(o => {
                      o[index] = values;
                      return o;
                    })
                  }
                />
              </div>
            </div>
          );
        })}
      </div>
      {(result?.status === 'error' || result?.status === 'partial') && (
        <DisplayFeedbacks messages={result.messages} />
      )}
      <div className={cx(flex, flexRow, flexDistribute, modalButtonsContainer)}>
        <Button
          disabled={applyDisabled}
          tooltip={applyTooltip}
          label="Apply impact"
          onClick={() =>
            apply(
              forms.current.slice(0, actions.length),
              actions.map(({ doFn }, index) => ({
                script: `(${doFn})(team,payload)`,
                payload: payloads[index] || {},
              })),
            )
          }
        />
      </div>
    </div>
  );
}

const advancedImpactSchema = {
  description: 'Advanced impact',
  properties: { script: schemaProps.script({ label: 'Advanced impact' }) },
};

interface ImpactModalAdvancedContentProps {
  team: STeam | STeam[] | undefined;
  onExit: () => void;
  refreshOverview: () => void;
}

export function ImpactModalAdvancedContent({
  team,
  onExit,
  refreshOverview,
}: ImpactModalAdvancedContentProps) {
  const [script, setScript] = React.useState('');
  const form = React.useRef<JSONForm>(null);

  const { result, apply, applyDisabled, applyTooltip } = useImpactRunner(
    team,
    onExit,
    refreshOverview,
  );

  return (
    <div className={cx(flex, flexColumn, grow, advancedImpactModalStyle)}>
      {result?.status === 'success' && <SuccessOverlay />}
      <JSONForm
        ref={form}
        value={{ script }}
        schema={advancedImpactSchema}
        onChange={({ script }) => {
          setScript(script);
        }}
      />
      {(result?.status === 'error' || result?.status === 'partial') && (
        <DisplayFeedbacks messages={result.messages} />
      )}
      <div className={cx(flex, flexRow, flexDistribute, modalButtonsContainer)}>
        <Button
          disabled={applyDisabled}
          tooltip={applyTooltip}
          label="Apply impact"
          onClick={() => apply([form.current], [{ script }])}
        />
      </div>
    </div>
  );
}

export interface ImpactModalContentProps {
  team: STeam | STeam[] | undefined;
  item?: ActionItem;
  onExit: () => void;
  refreshOverview: () => void;
}

export function ImpactModalContent({
  team,
  onExit,
  item,
  refreshOverview,
}: ImpactModalContentProps) {
  if (item?.do == null) {
    return <pre>Function and schema needed for impact</pre>;
  }
  try {
    const { actions, showAdvancedImpact } = JSON.parse(item?.do) as {
      type: string;
      actions: { doFn: string; schemaFn: string }[];
      showAdvancedImpact?: boolean;
    };

    return showAdvancedImpact ? (
      <ReparentableRoot>
        <TabLayout
          components={[
            {
              tabId: 'Impacts',
              content: (
                <ImpactModalComputedContent
                  team={team}
                  actions={actions}
                  onExit={onExit}
                  refreshOverview={refreshOverview}
                />
              ),
            },
            {
              tabId: 'Advanced impacts',
              content: (
                <ImpactModalAdvancedContent
                  team={team}
                  onExit={onExit}
                  refreshOverview={refreshOverview}
                />
              ),
            },
          ]}
          classNames={{
            header: tabsLineStyle,
            tabsClassName: overviewTabStyle,
            general: expandBoth,
          }}
          CustomTab={OverviewTab}
        />
      </ReparentableRoot>
    ) : (
      <ImpactModalComputedContent
        team={team}
        actions={actions}
        onExit={onExit}
        refreshOverview={refreshOverview}
      />
    );
  } catch (e) {
    wwarn(e);
    return <pre>Only wegas react formatting allowed</pre>;
  }
}

function SuccessOverlay(): JSX.Element {
  return (
    <div className={successOverlayStyle} title="Impact successfully applied">
      <IconComp icon="check" />
    </div>
  );
}

function DisplayFeedbacks({ messages }: { messages: string[] }): JSX.Element {
  return (
    <div className={errorMessageContainerStyle}>
      {messages.map((msg: string, index: number) => {
        return (
          <div key={index} className={cx(textCenter, autoMargin)}>
            {msg}
          </div>
        );
      })}
    </div>
  );
}
