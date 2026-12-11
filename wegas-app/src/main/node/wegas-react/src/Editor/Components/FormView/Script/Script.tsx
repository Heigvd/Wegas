import { parse } from '@babel/parser';
import { css } from '@emotion/css';
import { WidgetProps } from 'jsoninput/typings/types';
import { isEqual } from 'lodash-es';
import * as React from 'react';
import { IScript, IVariableDescriptor, IVariableInstance } from 'wegas-ts-api';
import { DropMenu } from '../../../../Components/DropMenu';
import { IconButton } from '../../../../Components/Inputs/Buttons/IconButton';
import { themeVar } from '../../../../Components/Theme/ThemeVars';
import { flex, grow, secondaryButtonStyle } from '../../../../css/classes';
import { runScript } from '../../../../store/slices/variableInstances';
import { selectCurrentPlayer } from '../../../../store/slices/players';
import { wwarn } from '../../../../Helper/wegaslog';
import { editorTabsTranslations } from '../../../../i18n/editorTabs/editorTabs';
import { useInternalTranslate } from '../../../../i18n/internalTranslator';
import { TempScriptEditor } from '../../ScriptEditors/TempScriptEditor';
import { CommonView, CommonViewContainer } from '../commonView';
import { Labeled, LabeledView } from '../labeled';
import { parseCodeIntoExpressions } from './Expressions/astManagement';
import {
  parseCode,
  removeFinalSemicolon,
} from './Expressions/expressionEditorHelpers';
import { WyswygScriptEditor } from './WyswygScriptEditor';
import { dispatch } from '../../../../store/store';

/**
 * Try to extract error message from error
 */
export function handleError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  } else if (typeof error === 'string') {
    return error;
  } else {
    wwarn('UnhandledError: ', error);
    return 'Something went wong';
  }
}

export const scriptEditStyle = css({
  minHeight: '5em',
  //width: '500px',
});

const operators = ['&&', '||'] as const;

type Operator = typeof operators[number];

export function isServerScript(mode?: ScriptMode) {
  return mode === 'GET' || mode === 'SET';
}

export function isScriptCondition(mode?: ScriptMode) {
  return mode === 'GET' || mode === 'GET_CLIENT';
}

export function isImpactCondition(mode?: ScriptMode){
  return mode === 'SET' || mode === 'SET_CLIENT';
}

export function isClientMode(mode?: ScriptMode) {
  return mode === 'GET_CLIENT' || mode === 'SET_CLIENT';
}

export function returnTypes(mode?: ScriptMode): string[] | undefined {
  return mode === 'GET_CLIENT' ? ['boolean'] : undefined;
}

function getContent(value: string | IScript | undefined): string {
  return value == null ? '' : typeof value === 'string' ? value : value.content;
}

/**
 * The && / || joining the top-level conditions, read from the AST (not a text
 * search, which strings or comments would fool). Undefined when the code has
 * no such operator (single condition) or doesn't parse.
 */
function getConditionOperator(
  code: string,
  mode?: ScriptMode,
): Operator | undefined {
  try {
    const statement = parse(code, {
      sourceType: isClientMode(mode) ? 'module' : 'script',
    }).program.body[0];
    if (
      statement?.type === 'ExpressionStatement' &&
      statement.expression.type === 'LogicalExpression'
    ) {
      const operator = statement.expression.operator;
      if (operator === operators[0] || operator === operators[1]) {
        return operator;
      }
    }
  } catch (e) {
    // unparsable code: no operator
  }
  return undefined;
}

function getCurrentOrDefaultOperator(code: string, mode?: ScriptMode): Operator {
  return getConditionOperator(code, mode) ?? operators[0];
}

/**
 * Text-based on purpose: a conservative guard that sends any code mentioning
 * both && and || (even nested in parentheses) to source mode, since the
 * WYSIWYG split would flatten nested conditions.
 */
function isSingleOperatorUsed(code: string) {
  return (
    (code && code.indexOf(operators[0]) === -1) ||
    code.indexOf(operators[1]) === -1
  );
}

/**
 * True when the code can't be shown in the WYSIWYG editor. Runs the same
 * (pure) checks the Script effects and each ExpressionEditor would run, so
 * such code opens directly in source mode instead of rendering WYSIWYG first
 * and falling back.
 * Not covered: unknown methods / argument type mismatches, which need the
 * variable list and schema (ExpressionEditor still falls back for those).
 */
function needsSourceMode(code: string, mode?: ScriptMode): boolean {
  if (code === '') {
    return false;
  }
  if (!isSingleOperatorUsed(code)) {
    return true;
  }
  try {
    return parseCodeIntoExpressions(code, mode).some(
      statement => typeof parseCode(statement, mode) === 'string',
    );
  } catch (e) {
    return true;
  }
}

export interface ScriptView {
  mode: ScriptMode;
}

export interface ScriptProps
  extends WidgetProps.BaseProps<LabeledView & CommonView & ScriptView> {
  value?: string | IScript | undefined;
  context?: IVariableDescriptor<IVariableInstance>;
  onChange: (code: IScript) => void;
}

export function Script({
  view,
  errorMessage,
  value,
  context,
  onChange,
}: ScriptProps) {
  const [error, setError] = React.useState(errorMessage);
  // decide upfront: no WYSIWYG render-then-fallback for non-WYSIWYG code
  const [srcMode, setSrcMode] = React.useState(() =>
    needsSourceMode(getContent(value), view.mode),
  );
  // initialised with the content: TempScriptEditor reads it once, when it
  // mounts, which can now be on the first render
  const script = React.useRef(getContent(value));
  const [statements, setStatements] = React.useState<string[]>([]);
  const [operator, setOperator] = React.useState<Operator>(() =>
    getCurrentOrDefaultOperator(script.current, view.mode),
  );
  const i18nValues = useInternalTranslate(editorTabsTranslations);

  const { mode, label, description } = view;

  const testScript = React.useCallback(
    (value: string | IScript) => {
      try {
        dispatch(
          runScript(value, selectCurrentPlayer(), context),
        );
        setError(undefined);
      } catch (error) {
        setError([handleError(error)]);
      }
    },
    [context],
  );

  // The stored script carries more than content/language (e.g. parentId,
  // parentType): keep a ref, so that typing the original code back gives an
  // object equal to the stored one and avoids a dirty form.
  // Kept in a ref so onCodeChange stays stable: TempScriptEditor subscribes a
  // new Monaco listener (never disposed) each time its onChange changes.
  // ==> See PMG-257-listener-leak PR
  const storedScriptRef = React.useRef<IScript>();
  storedScriptRef.current =
    value != null && typeof value === 'object' ? value : undefined;

  const onCodeChange = React.useCallback(
    (code: string) => {
      if (code !== script.current) {
        script.current = code;
        const storedScript = storedScriptRef.current;
        const language = isClientMode(mode) ? 'typescript' : 'javascript';
        // keep the stored spelling (e.g. legacy "JavaScript") to avoid dirty form
        const keepStoredLanguage =
          storedScript?.language?.toLowerCase() === language;

        onChange({
          ...storedScript,
          '@class': 'Script',
          content: code,
          language: keepStoredLanguage ? storedScript!.language : language,
        });
      }
    },
    [onChange, mode],
  );

  const onStatementsChange = React.useCallback(
    (statements: string[], op: Operator = operator) => {
      const splitter = isScriptCondition(mode) ? op : ';';
      const newValue =
        statements.map(removeFinalSemicolon).join(splitter + '\n') + ';';
      try {
        parse(newValue, {
          sourceType: isClientMode(mode) ? 'module' : 'script',
        }).program.body;

        onCodeChange(newValue);
        setStatements(statements);
      } catch (e) {
        setError([handleError(e)]);
      }
    },
    [mode, onCodeChange, operator],
  );

  /**
   * Regenerate the code only when the user actually picks another operator.
   * Never do it on mount (e.g. in an effect): rebuilding the code from the
   * parsed statements drops trailing newlines, comments and spacing, which
   * would emit a spurious onChange and mark the form dirty.
   */
  const onSelectOperator = React.useCallback(
    (op: Operator) => {
      setOperator(op);
      if (op !== operator && !srcMode && (error == null || error.length === 0)) {
        onStatementsChange(statements, op);
      }
    },
    [operator, srcMode, error, statements, onStatementsChange],
  );

  React.useEffect(() => {
    setError(errorMessage);
  }, [errorMessage]);

  React.useEffect(() => {
    if (error !== undefined && error.length > 0) {
      setSrcMode(true);
    }
  }, [error]);

  React.useEffect(() => {
    const newValue = getContent(value);
    if (script.current !== newValue) {
      script.current = newValue;
      setOperator(getCurrentOrDefaultOperator(script.current, mode));
    }
  }, [value, mode]);

  React.useEffect(() => {
    try {
      const newValue = getContent(value);
      if (newValue === '') {
        setStatements([]);
      } else {
        const newStatements = parseCodeIntoExpressions(newValue, mode);
        if(isSingleOperatorUsed(newValue)) {
          setStatements(oldStatements => {
            if (isEqual(oldStatements, newStatements)) {
              return oldStatements;
            } else {
              return newStatements;
            }
          });
          // Keep the operator in sync with the code, including edits typed in
          // source mode (the [value] effect skips those). Without an operator
          // in the code (single statement), keep the user's choice.
          const codeOperator = isScriptCondition(mode)
            ? getConditionOperator(newValue, mode)
            : undefined;
          if (codeOperator != null) {
            setOperator(codeOperator);
          }
          setError(undefined);
        }
        else {
          setSrcMode(true);
        }
      }
    } catch (e) {
      setError([handleError(e)]);
    }
  }, [mode, value]);

  return (
    <CommonViewContainer view={view} errorMessage={error}>
      <Labeled label={label} description={description}>
        {({ labelNode }) => {
          return (
            <>
              <div className={flex}>
                <div className={grow}>{labelNode}</div>
                <IconButton
                  icon="code"
                  disabled={
                    error != null ||
                    // WYSIWYG can't represent mixed && / ||: its statements
                    // would be stale and rebuild (corrupt) the code
                    (srcMode && !isSingleOperatorUsed(getContent(value)))
                  }
                  tooltip={i18nValues.variableProperties.toggleCoding}
                  pressed={error !== undefined}
                  onClick={() => setSrcMode(sm => !sm)}
                />
                {mode === 'SET' && (
                  <IconButton
                    icon="play"
                    tooltip={i18nValues.variableProperties.runScripts}
                    onClick={() => testScript(script.current)}
                  />
                )}
                {!srcMode && isScriptCondition(mode) && (
                  <DropMenu
                    label={operator}
                    items={operators.map(o => ({ label: o, value: o }))}
                    onSelect={({ label }) => onSelectOperator(label)}
                    buttonClassName={secondaryButtonStyle}
                  />
                )}
              </div>
              <div
                className={css({
                  border: '1px solid ' + themeVar.colors.DisabledColor,
                  padding: '5px',
                })}
              >
                {srcMode ? (
                  <TempScriptEditor
                    language={
                      isServerScript(mode) ? 'javascript' : 'typescript'
                    }
                    initialValue={script.current}
                    onChange={onCodeChange}
                    minimap={false}
                    noGutter={true}
                    returnType={returnTypes(mode)}
                    resizable
                  />
                ) : (
                  <WyswygScriptEditor
                    expressions={statements}
                    onChange={onStatementsChange}
                    mode={mode}
                      setError={ errors => setError(errors)}
                  />
                )}
              </div>
            </>
          );
        }}
      </Labeled>
    </CommonViewContainer>
  );
}
