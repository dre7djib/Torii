import React, { useEffect, useState } from 'react';
import { i18n } from '@kbn/i18n';
import { EuiBadge, EuiToolTip } from '@elastic/eui';
import type { Api } from '../api';
import type { Me } from '../state/types';

// What the caller's ACL lets them read, so an empty result is not mistaken for an outage.
// A failed call shows nothing.
export const ScopeBadge: React.FC<{ api: Api }> = ({ api }) => {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    api
      .me()
      .then((m) => live && setMe(m))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);
  if (!me || me.indices.length === 0) return null;
  const tip = i18n.translate('proxyAsk.scope.tooltip', {
    defaultMessage: 'Teams: {teams}. You can only query these indices:',
    values: { teams: me.teams.join(', ') },
  });
  return (
    <EuiToolTip
      content={
        <>
          {tip}
          <ul>
            {me.indices.map((ix) => (
              <li key={ix}>{ix}</li>
            ))}
          </ul>
        </>
      }
    >
      <EuiBadge color="hollow" iconType="database" tabIndex={0} data-test-subj="proxyAskScope">
        {i18n.translate('proxyAsk.scope.badge', {
          defaultMessage: 'Index: {indices}',
          values: { indices: me.indices.join(', ') },
        })}
      </EuiBadge>
    </EuiToolTip>
  );
};
