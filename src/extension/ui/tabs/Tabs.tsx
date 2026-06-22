import React, { Children, createContext, isValidElement, useContext, useId, useMemo, useState } from "react";
import { ui } from "../styles";

interface TabsContextValue {
  activeValue: string;
  setActiveValue: (value: string) => void;
  headerActions: Map<string, React.ReactNode>;
  idBase: string;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext() {
  const context = useContext(TabsContext);
  if (!context) {
    throw new Error("Tabs components must be used within <Tabs>");
  }
  return context;
}

interface TabsRootProps {
  defaultValue: string;
  children: React.ReactNode;
}

interface TabsListProps {
  children: React.ReactNode;
}

interface TabsTriggerProps {
  value: string;
  children: React.ReactNode;
}

interface TabsContentProps {
  children: React.ReactNode;
}

interface TabsPageProps {
  value: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

function collectHeaderActions(children: React.ReactNode, actions = new Map<string, React.ReactNode>()) {
  Children.forEach(children, (child) => {
    if (!isValidElement<{ children?: React.ReactNode }>(child)) return;

    if (child.type === TabsPage) {
      const pageChild = child as React.ReactElement<TabsPageProps>;
      actions.set(pageChild.props.value, pageChild.props.headerAction ?? null);
      return;
    }

    if (child.props.children !== undefined) {
      collectHeaderActions(child.props.children, actions);
    }
  });

  return actions;
}

function TabsRoot(props: TabsRootProps) {
  const [activeValue, setActiveValue] = useState(props.defaultValue);
  const idBase = useId();
  const headerActions = useMemo(() => collectHeaderActions(props.children), [props.children]);

  const contextValue = useMemo(() => ({
    activeValue,
    setActiveValue,
    headerActions,
    idBase,
  }), [activeValue, headerActions, idBase]);

  return (
    <TabsContext.Provider value={contextValue}>
      {props.children}
    </TabsContext.Provider>
  );
}

function TabsList(props: TabsListProps) {
  return (
    <div style={ui.tabBar} role="tablist">
      {props.children}
    </div>
  );
}

function TabsTrigger(props: TabsTriggerProps) {
  const { activeValue, setActiveValue, idBase } = useTabsContext();
  const active = activeValue === props.value;
  const triggerId = `${idBase}-${props.value}-tab`;
  const panelId = `${idBase}-${props.value}-panel`;

  return (
    <button
      id={triggerId}
      aria-controls={panelId}
      aria-selected={active}
      onClick={() => setActiveValue(props.value)}
      role="tab"
      style={ui.tabBtn(active)}
      tabIndex={active ? 0 : -1}
      type="button"
    >
      {props.children}
    </button>
  );
}

function TabsContent(props: TabsContentProps) {
  return <div style={ui.tabContent}>{props.children}</div>;
}

function TabsPage(props: TabsPageProps) {
  const { activeValue, idBase } = useTabsContext();
  const active = activeValue === props.value;

  if (!active) return null;

  return (
    <div
      aria-labelledby={`${idBase}-${props.value}-tab`}
      id={`${idBase}-${props.value}-panel`}
      role="tabpanel"
      style={{ height: "100%" }}
    >
      {props.children}
    </div>
  );
}

function TabsHeaderAction() {
  const { activeValue, headerActions } = useTabsContext();
  return <>{headerActions.get(activeValue) ?? null}</>;
}

export const Tabs = Object.assign(TabsRoot, {
  List: TabsList,
  Trigger: TabsTrigger,
  Content: TabsContent,
  Page: TabsPage,
  HeaderAction: TabsHeaderAction,
});
