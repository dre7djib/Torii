import React from 'react';
import { i18n } from '@kbn/i18n';
import { EuiFlexGroup, EuiFlexItem, EuiSuperDatePicker, EuiSwitch } from '@elastic/eui';
import type { TimeRange } from '../state/types';

const DEFAULT: TimeRange = { from: 'now-24h', to: 'now' };

// Off: questions read all data. On: the proxy adds the window to every query as an @timestamp filter.
export const TimeRangeBar: React.FC<{
  range: TimeRange | null;
  onChange: (r: TimeRange | null) => void;
  disabled?: boolean;
}> = ({ range, onChange, disabled }) => (
  <EuiFlexGroup gutterSize="s" alignItems="center" justifyContent="flexEnd" responsive={false} wrap>
    <EuiFlexItem grow={false}>
      <EuiSwitch
        compressed
        label={i18n.translate('proxyAsk.range.switch', { defaultMessage: 'Time range' })}
        checked={range !== null}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked ? DEFAULT : null)}
        data-test-subj="proxyAskRangeSwitch"
      />
    </EuiFlexItem>
    {range && (
      <EuiFlexItem grow={false} data-test-subj="proxyAskRangePicker">
        <EuiSuperDatePicker
          compressed
          width="auto"
          start={range.from}
          end={range.to}
          isDisabled={disabled}
          showUpdateButton={false}
          onTimeChange={({ start, end }) => onChange({ from: start, to: end })}
        />
      </EuiFlexItem>
    )}
  </EuiFlexGroup>
);
