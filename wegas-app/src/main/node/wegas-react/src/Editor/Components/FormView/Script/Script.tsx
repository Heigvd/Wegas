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
 * True when the WYSIWYG can split a condition into statements and join them
 * back without changing its meaning: a single expression whose conditions are
 * all joined by the same && or || operator, with none nested. Always true for
 * non-condition modes, which are split on ';'.
 */
function canSplitLosslessly(code: string, mode?: ScriptMode): boolean {
  if (code === '' || !isScriptCondition(mode)) {
    return true;
  }
  let body;
  try {
    body = parse(code, {
      sourceType: isClientMode(mode) ? 'module' : 'script',
    }).program.body;
  } catch (e) {
    return false;
  }
  const [first, ...rest] = body;
  if (first == null) {
    return true; // only comments
  }
  if (
    first.type !== 'ExpressionStatement' ||
    !rest.every(statement => statement.type === 'EmptyStatement')
  ) {
    // if "rest" contains other statements, display in code view
    return false;
  }
  let expression = first.expression;
  if (expression.type !== 'LogicalExpression') {
    return true; // a single condition
  }
  const operator = expression.operator;
  // ?? is split like && / || but would be joined back with one of them
  if (operator !== operators[0] && operator !== operators[1]) {
    return false;
  }
  // "a && b && c" parses as ((a && b) && c): walk down the left side, where
  // each right side is one condition
  while (expression.type === 'LogicalExpression') {
    if (
      expression.operator !== operator ||
      expression.right.type === 'LogicalExpression'
    ) {
      return false;
    }
    expression = expression.left;
  }
  return true;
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
  if (!canSplitLosslessly(code, mode)) {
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
  const [srcMode, setSrcMode] = React.useState(() =>
    needsSourceMode(getContent(value), view.mode),
  );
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

  //Regenerate the code only when the user actually picks another operator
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
        if (canSplitLosslessly(newValue, mode)) {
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
                    // WYSIWYG can't represent this code: its statements
                    // would be stale and rebuild (corrupt) the code
                    (srcMode && !canSplitLosslessly(getContent(value), mode))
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
