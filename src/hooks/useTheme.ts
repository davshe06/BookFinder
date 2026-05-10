import { useColorScheme } from 'react-native';
import { dark, light, ThemeColors } from '../theme';

export function useTheme(): ThemeColors {
  const scheme = useColorScheme();
  return scheme === 'dark' ? dark : light;
}
