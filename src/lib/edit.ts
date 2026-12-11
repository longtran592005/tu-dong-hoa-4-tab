import type { Condition, Project, Rule } from '../types';

export function renameTagInCondition(
  condition: Condition,
  oldTag: string,
  newTag: string,
): Condition {
  const same = (tag: string) => tag.toLowerCase() === oldTag.toLowerCase();
  switch (condition.kind) {
    case 'truth':
      return same(condition.tag) ? { ...condition, tag: newTag } : condition;
    case 'compare': {
      const left =
        condition.left.kind === 'device' && same(condition.left.tag)
          ? { ...condition.left, tag: newTag }
          : condition.left;
      const right =
        condition.right.kind === 'device' && same(condition.right.tag)
          ? { ...condition.right, tag: newTag }
          : condition.right;
      return { ...condition, left, right };
    }
    case 'and':
      return {
        ...condition,
        items: condition.items.map((item) => renameTagInCondition(item, oldTag, newTag)),
      };
    case 'or':
      return {
        ...condition,
        items: condition.items.map((item) => renameTagInCondition(item, oldTag, newTag)),
      };
    case 'not':
      return {
        ...condition,
        item: renameTagInCondition(condition.item, oldTag, newTag),
      };
    default:
      return condition;
  }
}

export function conditionReferencesTag(condition: Condition, tag: string): boolean {
  switch (condition.kind) {
    case 'truth':
      return condition.tag.toLowerCase() === tag.toLowerCase();
    case 'compare':
      return (
        (condition.left.kind === 'device' &&
          condition.left.tag.toLowerCase() === tag.toLowerCase()) ||
        (condition.right.kind === 'device' &&
          condition.right.tag.toLowerCase() === tag.toLowerCase())
      );
    case 'and':
    case 'or':
      return condition.items.some((item) => conditionReferencesTag(item, tag));
    case 'not':
      return conditionReferencesTag(condition.item, tag);
    default:
      return false;
  }
}

export function ruleReferencesTag(rule: Rule, tag: string): boolean {
  return (
    rule.action.tag.toLowerCase() === tag.toLowerCase() ||
    conditionReferencesTag(rule.condition, tag)
  );
}

export function renameTagInProject(
  project: Project,
  oldTag: string,
  newTag: string,
): Project {
  return {
    ...project,
    rules: project.rules.map((rule) => ({
      ...rule,
      action:
        rule.action.tag.toLowerCase() === oldTag.toLowerCase()
          ? { ...rule.action, tag: newTag }
          : rule.action,
      condition: renameTagInCondition(rule.condition, oldTag, newTag),
    })),
  };
}

export function thatReferencedTag(project: Project, tag: string): Rule[] {
  return project.rules.filter((rule) => ruleReferencesTag(rule, tag));
}
