import { getSystemInfo } from '../api/system';
import { useAsync } from './useAsync';

export function useSystemInfo() {
  return useAsync((signal) => getSystemInfo(signal), 'system');
}
