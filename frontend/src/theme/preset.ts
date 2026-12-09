import { definePreset } from '@primeuix/styled'

const v = (name: string) => `var(--im-${name})`

// Both colour schemes map to the same --im-* variables: themes.css already
// switches their values with html[data-theme] and data-theme-preset.
const both = <T>(tokens: T) => ({ light: tokens, dark: tokens })

export const imPreset = definePreset({
  semantic: {
    transitionDuration: '0.15s',
    focusRing: { width: v('border-width'), style: 'solid', color: v('focus-ring'), offset: v('border-width'), shadow: 'none' },
    disabledOpacity: '0.5',
    iconSize: v('font-size-base'),
    anchorGutter: v('space-0-5'),
    primary: {},
    formField: {
      paddingX: v('space-3'),
      paddingY: v('space-1'),
      sm: { fontSize: v('font-size-xs'), paddingX: v('space-2'), paddingY: v('space-0-5') },
      lg: { fontSize: v('font-size-base'), paddingX: v('space-4'), paddingY: v('space-2') },
      borderRadius: v('radius-xs'),
      focusRing: { width: v('border-width'), style: 'solid', color: v('focus-ring'), offset: v('border-width'), shadow: 'none' },
      transitionDuration: '0.15s',
    },
    list: {
      padding: v('space-1'),
      gap: v('space-0-5'),
      header: { padding: v('space-2') },
      option: { padding: `${v('space-1')} ${v('space-3')}`, borderRadius: v('radius-md') },
      optionGroup: { padding: `${v('space-1')} ${v('space-3')}`, fontWeight: '600' },
    },
    overlay: {
      select: { borderRadius: v('radius-md'), shadow: v('shadow-dropdown') },
      popover: { borderRadius: v('radius-md'), padding: v('space-3'), shadow: v('shadow-dropdown') },
      modal: { borderRadius: v('radius-md'), padding: v('space-4'), shadow: v('shadow-modal') },
      navigation: { shadow: v('shadow-dropdown') },
    },
    navigation: {
      list: { padding: v('space-1'), gap: v('space-0-5') },
      item: { padding: `${v('space-1')} ${v('space-3')}`, borderRadius: v('radius-md'), gap: v('space-2') },
      submenuLabel: { padding: `${v('space-1')} ${v('space-3')}`, fontWeight: '600' },
      submenuIcon: { size: v('font-size-sm') },
    },
    colorScheme: both({
      surface: {},
      primary: {
        color: v('accent'),
        contrastColor: v('on-accent'),
        hoverColor: v('accent'),
        activeColor: v('accent'),
      },
      highlight: {
        background: v('selected-bg'),
        focusBackground: v('selected-bg'),
        color: v('text'),
        focusColor: v('text'),
      },
      mask: { background: v('scrim'), color: v('text-muted') },
      formField: {
        background: v('input-bg'),
        disabledBackground: v('bg-subtle'),
        filledBackground: v('input-bg'),
        filledHoverBackground: v('input-bg'),
        filledFocusBackground: v('input-bg'),
        borderColor: v('input-border'),
        hoverBorderColor: v('accent'),
        focusBorderColor: v('accent'),
        invalidBorderColor: v('danger'),
        color: v('input-text'),
        disabledColor: v('text-faint'),
        placeholderColor: v('text-faint'),
        invalidPlaceholderColor: v('danger'),
        floatLabelColor: v('text-muted'),
        floatLabelFocusColor: v('accent'),
        floatLabelActiveColor: v('text-muted'),
        floatLabelInvalidColor: v('danger'),
        iconColor: v('text-muted'),
        shadow: 'none',
      },
      text: {
        color: v('text'),
        hoverColor: v('text'),
        mutedColor: v('text-muted'),
        hoverMutedColor: v('text'),
      },
      content: { background: v('bg-card'), hoverBackground: v('bg-elevated'), borderColor: v('border'), color: v('text'), hoverColor: v('text') },
      overlay: {
        select: { background: v('bg-elevated'), borderColor: v('border'), color: v('text') },
        popover: { background: v('bg-elevated'), borderColor: v('border'), color: v('text') },
        modal: { background: v('bg-card'), borderColor: v('border'), color: v('text') },
      },
      list: {
        option: {
          focusBackground: v('bg-subtle'),
          selectedBackground: v('selected-bg'),
          selectedFocusBackground: v('selected-bg'),
          color: v('text'),
          focusColor: v('text'),
          selectedColor: v('text'),
          selectedFocusColor: v('text'),
          icon: { color: v('text-muted'), focusColor: v('text') },
        },
        optionGroup: { background: 'transparent', color: v('text-muted') },
      },
      navigation: {
        item: {
          focusBackground: v('bg-subtle'),
          activeBackground: v('bg-subtle'),
          color: v('text'),
          focusColor: v('text'),
          activeColor: v('text'),
          icon: { color: v('text-muted'), focusColor: v('text'), activeColor: v('text') },
        },
        submenuLabel: { background: 'transparent', color: v('text-muted') },
        submenuIcon: { color: v('text-muted'), focusColor: v('text'), activeColor: v('text') },
      },
    }),
  },
  components: {
    button: {
      root: {
        borderRadius: v('radius-xs'),
        roundedBorderRadius: v('radius-xl'),
        paddingX: v('space-3'),
        paddingY: v('space-1'),
        gap: v('space-1'),
        sm: { fontSize: v('font-size-xs'), paddingX: v('space-2'), paddingY: v('space-0-5') },
        lg: { fontSize: v('font-size-base'), paddingX: v('space-4'), paddingY: v('space-2') },
        label: { fontWeight: '500' },
        raisedShadow: 'none',
        focusRing: { width: v('border-width'), style: 'solid', offset: v('border-width'), shadow: 'none' },
        transitionDuration: '0.15s',
      },
      colorScheme: both({
        root: {
          primary: {
            background: v('accent'),
            hoverBackground: v('accent'),
            activeBackground: v('accent'),
            borderColor: v('accent'),
            hoverBorderColor: v('accent'),
            activeBorderColor: v('accent'),
            color: v('on-accent'),
            hoverColor: v('on-accent'),
            activeColor: v('on-accent'),
            focusRing: { color: v('focus-ring'), shadow: 'none' },
          },
          secondary: {
            background: v('btn-bg'),
            hoverBackground: v('bg-elevated'),
            activeBackground: v('bg-elevated'),
            borderColor: v('border'),
            hoverBorderColor: v('border'),
            activeBorderColor: v('border'),
            color: v('btn-text'),
            hoverColor: v('btn-text'),
            activeColor: v('btn-text'),
            focusRing: { color: v('focus-ring'), shadow: 'none' },
          },
          danger: {
            background: v('danger'),
            hoverBackground: v('danger'),
            activeBackground: v('danger'),
            borderColor: v('danger'),
            hoverBorderColor: v('danger'),
            activeBorderColor: v('danger'),
            color: v('on-accent'),
            hoverColor: v('on-accent'),
            activeColor: v('on-accent'),
            focusRing: { color: v('focus-ring'), shadow: 'none' },
          },
        },
        text: {
          primary: { hoverBackground: v('bg-subtle'), activeBackground: v('bg-subtle'), color: v('text') },
          secondary: { hoverBackground: v('bg-subtle'), activeBackground: v('bg-subtle'), color: v('text-muted') },
        },
      }),
      // PrimeVue hardcodes the default button font size at 1rem and has no token for it.
      css: () => '.p-button { font-size: var(--im-font-size-sm); }',
    },
    inputtext: {
      root: { paddingX: v('space-3'), paddingY: v('space-1'), borderRadius: v('radius-xs') },
      css: () => '.p-inputtext { font-size: var(--im-font-size-sm); height: var(--im-control-height); box-sizing: border-box; }',
    },
    select: {
      root: { paddingX: v('space-3'), paddingY: v('space-1'), borderRadius: v('radius-xs') },
      css: () => '.p-select { min-height: var(--im-control-height); box-sizing: border-box; font-size: var(--im-font-size-sm); }',
    },
    dialog: {
      // definePreset is not merged with a base preset, so every token the Dialog reads is set here.
      root: {
        background: v('bg-card'),
        borderColor: v('border'),
        color: v('text'),
        borderRadius: v('radius-md'),
        shadow: v('shadow-modal'),
      },
      header: { padding: v('space-4'), gap: v('space-2') },
      title: { fontSize: v('font-size-base'), fontWeight: '600' },
      content: { padding: `0 ${v('space-4')} ${v('space-4')}` },
      footer: { padding: `0 ${v('space-4')} ${v('space-4')}`, gap: v('space-2') },
      css: () => '.p-dialog { color: var(--im-text); width: var(--im-dialog-width); }',
    },
    menu: {
      root: {
        background: v('bg-elevated'),
        borderColor: v('border'),
        color: v('text'),
        borderRadius: v('radius-md'),
        shadow: v('shadow-dropdown'),
        transitionDuration: '0.15s',
      },
      list: { padding: v('space-1'), gap: v('space-0-5') },
      separator: { borderColor: v('border') },
    },
  },
})

export const primeVueConfig = {
  theme: {
    preset: imPreset,
    options: { darkModeSelector: '[data-theme="dark"]', cssLayer: false as const },
  },
}
