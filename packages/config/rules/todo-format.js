const TODO_WITHOUT_ISSUE = /\bTODO\b(?!\(#\d+\))/;

/** @type {import('eslint').Rule.RuleModule} */
export const todoFormat = {
  meta: {
    type: 'suggestion',
    docs: { description: 'Require TODO comments to reference an issue as TODO(#123)' },
    schema: [],
    messages: {
      malformed: 'TODO comments must reference an issue, for example TODO(#123): description.',
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (TODO_WITHOUT_ISSUE.test(comment.value)) {
            context.report({ loc: comment.loc, messageId: 'malformed' });
          }
        }
      },
    };
  },
};
