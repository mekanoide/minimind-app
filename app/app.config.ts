/*
 * Nuxt UI marks focus on text fields with a translucent 3px outline on top of
 * the inset ring, which reads as a double border. Replace it with one 2px
 * primary ring drawn by an inset outline: unlike the inset box-shadow ring, it
 * follows the global squircle corner shape cleanly and does not affect layout.
 * Important overrides the theme's focus-visible utilities.
 */
const fieldFocus =
  'focus-visible:outline-2! focus-visible:-outline-offset-2! focus-visible:outline-primary! focus-visible:ring-0!'

export default defineAppConfig({
  ui: {
    colors: {
      primary: 'var(--primary)',
      neutral: 'neutral'
    },
    icons: {
      // Nuxt UI defaults to Lucide; map every default to Iconoven so the whole
      // interface shares one icon family. Icons are bundled at build time from
      // the installed `@iconify-json/iconoven` package (see `icon` in
      // nuxt.config.ts), with no remote API fetch at runtime.
      arrowDown: 'i-iconoven-arrow-down',
      arrowLeft: 'i-iconoven-arrow-left',
      arrowRight: 'i-iconoven-arrow-right',
      arrowUp: 'i-iconoven-arrow-up',
      caution: 'i-iconoven-alert-circle',
      check: 'i-iconoven-check',
      chevronDoubleLeft: 'i-iconoven-chevrons-left',
      chevronDoubleRight: 'i-iconoven-chevrons-right',
      chevronDown: 'i-iconoven-chevron-down',
      chevronLeft: 'i-iconoven-chevron-left',
      chevronRight: 'i-iconoven-chevron-right',
      chevronUp: 'i-iconoven-chevron-up',
      close: 'i-iconoven-close',
      copy: 'i-iconoven-copy',
      copyCheck: 'i-iconoven-copy-check',
      dark: 'i-iconoven-moon',
      drag: 'i-iconoven-drag-handle',
      ellipsis: 'i-iconoven-more-horizontal',
      error: 'i-iconoven-x-circle',
      external: 'i-iconoven-external-link',
      eye: 'i-iconoven-eye',
      eyeOff: 'i-iconoven-eye-off',
      file: 'i-iconoven-file',
      folder: 'i-iconoven-folder',
      folderOpen: 'i-iconoven-folder-open',
      hash: 'i-iconoven-hashtag',
      info: 'i-iconoven-info-circle',
      light: 'i-iconoven-sun',
      loading: 'i-iconoven-spinner',
      menu: 'i-iconoven-menu',
      minus: 'i-iconoven-minus',
      // Iconoven ships distinct chevrons; its own sidebar-collapse and
      // sidebar-expand share one body, so the toggle would never change.
      panelClose: 'i-iconoven-chevrons-left',
      panelOpen: 'i-iconoven-chevrons-right',
      plus: 'i-iconoven-plus',
      reload: 'i-iconoven-refresh',
      search: 'i-iconoven-search',
      stop: 'i-iconoven-stop',
      star: 'i-iconoven-star',
      success: 'i-iconoven-check-circle',
      system: 'i-iconoven-monitor',
      tip: 'i-iconoven-lightbulb',
      upload: 'i-iconoven-upload',
      warning: 'i-iconoven-warning-triangle'
    },
    alert: {
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: { root: 'bg-primary-bg text-inverted' }
        }
      ]
    },
    badge: {
      slots: {
        base: 'text-xs px-2 py-1 gap-1 rounded-xl',
        leadingIcon: 'size-4',
        leadingAvatarSize: '3xs',
        trailingIcon: 'size-4'
      },
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: 'bg-primary-bg text-inverted'
        }
      ]
    },
    button: {
      slots: {
        base: 'font-bold rounded-xl justify-center'
      },
      variants: {
        outline: {
          class: 'bg-transparent'
        }
      },
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class:
            'bg-primary-bg text-inverted hover:bg-primary-bg/90 active:bg-primary-bg/80 disabled:bg-primary-bg aria-disabled:bg-primary-bg'
        },
        {
          color: 'neutral',
          variant: 'outline',
          class: 'bg-transparent ring'
        },
        {
          color: 'neutral',
          variant: 'ghost',
          class:
            'hover:bg-neutral-900/10 hover:dark:bg-neutral-100/10 active:bg-neutral-900/10 active:dark:bg-neutral-100/20'
        }
      ]
    },
    calendar: {
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: {
            cellTrigger: 'data-selected:bg-primary-bg data-selected:text-inverted'
          }
        }
      ]
    },
    card: {
      slots: {
        root: 'rounded-xl'
      }
    },
    dropdownMenu: {
      slots: {
        content: 'rounded-xl shadow-lg p-2 bg-default/80 backdrop-blur-xl ring'
      }
    },
    slideover: {
      slots: {
        overlay: 'bg-default/40 backdrop-blur-sm',
        content: 'rounded-xl shadow-lg p-4 bg-default/80 backdrop-blur-xl'
      },
      variants: {
        side: {
          left: {
            content: 'left-0 top-0 bottom-0 origin-left max-w-[80%] rounded-l-none'
          },
          right: {
            content: 'right-0 top-0 bottom-0 origin-right max-w-[80%] rounded-r-none'
          },
          top: {
            content: 'left-2 right-2 top-2 origin-top'
          },
          bottom: {
            content: 'left-2 right-2 bottom-2 origin-bottom'
          }
        }
      }
    },
    checkbox: {
      slots: {
        base: 'rounded-xl border border-default'
      },
      variants: {
        color: {
          primary: {
            indicator: 'bg-primary-bg'
          }
        }
      }
    },
    chip: {
      variants: {
        color: {
          primary: 'bg-default text-primary'
        },
        size: {
          '3xl': 'h-4 min-w-4 text-xs'
        }
      }
    },
    drawer: {
      slots: {
        overlay: 'bg-default/40',
        content: 'bg-default/80 backdrop-blur-xl ring-0 shadow-lg',
        container: 'rounded-xl shadow-lg'
      },
      variants: {
        inset: {
          true: {
            content: 'rounded-xl'
          }
        }
      },
      compoundVariants: [
        {
          direction: 'bottom',
          inset: true,
          class: { content: 'inset-x-0 bottom-0 rounded-b-none', container: 'rounded-b-none' }
        }
      ]
    },
    contextMenu: {
      slots: {
        content: 'rounded-xl shadow-lg bg-default/80 backdrop-blur-xl p-2 ring'
      }
    },
    input: {
      slots: {
        base: 'rounded-xl'
      },
      variants: {
        variant: {
          outline: fieldFocus,
          subtle: fieldFocus
        }
      }
    },
    inputMenu: {
      slots: {
        base: 'rounded-xl',
        tagsItem: 'rounded-xl bg-primary-bg text-inverted font-bold ring',
        tagsItemDelete: 'text-inverted'
      },
      variants: {
        variant: {
          outline: fieldFocus,
          subtle: fieldFocus
        }
      }
    },
    link: {
      variants: {
        outline: {
          class: 'bg-transparent'
        }
      },
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: 'text-neutral-800'
        },
        {
          color: 'neutral',
          variant: 'ghost',
          class: 'text-primary dark:text-inverted'
        },
        {
          color: 'neutral',
          variant: 'outline',
          class: 'bg-none'
        }
      ]
    },
    modal: {
      slots: {
        overlay: 'bg-default/40 backdrop-blur-sm',
        header: 'text-2xl py-6 sm:px-6',
        close: 'absolute top-6 end-4',
        content: 'bg-default/80 backdrop-blur-xl divide-y-0',
        body: 'p-4 sm:p-4'
      },
      variants: {
        fullscreen: {
          false: {
            content: 'rounded-xl shadow-lg ring'
          }
        }
      }
    },
    pageCard: {
      slots: {
        root: 'rounded-xl'
      }
    },
    select: {
      slots: {
        base: 'rounded-xl'
      },
      variants: {
        variant: {
          outline: fieldFocus,
          subtle: fieldFocus
        }
      }
    },
    selectMenu: {
      slots: {
        base: 'rounded-xl',
        tagsItem: 'rounded-xl bg-primary-bg text-inverted font-bold',
        tagsItemDelete: 'text-inverted'
      },
      variants: {
        variant: {
          outline: fieldFocus,
          subtle: fieldFocus
        }
      }
    },
    switch: {
      slots: {
        base: 'data-[state=unchecked]:bg-[var(--ui-switch-off)]',
        thumb: 'bg-[var(--ui-text-inverted)]'
      },
      variants: {
        color: {
          primary: {
            base: 'data-[state=checked]:bg-primary-bg'
          }
        }
      }
    },
    textarea: {
      slots: {
        base: 'rounded-xl bg-transparent'
      },
      variants: {
        variant: {
          outline: fieldFocus,
          subtle: fieldFocus
        }
      },
      variant: {
        outline: 'bg-transparent ring-neutral-900/20 dark:ring-neutral-100/20'
      }
    },
    popover: {
      slots: {
        content: 'rounded-xl shadow-lg p-4 bg-default/80 backdrop-blur-xl ring'
      }
    },
    tooltip: {
      slots: {
        content: 'rounded-xl shadow-lg p-4 bg-default/80 backdrop-blur-xl ring'
      }
    },
    separator: {},
    toast: {
      slots: {
        root: 'rounded-xl shadow-lg p-4 bg-default/80 backdrop-blur-xl ring-0'
      }
    }
  }
})
