export default defineAppConfig({
  ui: {
    colors: {
      primary: 'var(--primary)',
      neutral: 'neutral'
    },
    badge: {
      slots: {
        base: 'text-xs px-2 py-1 gap-1 rounded-3xl',
        leadingIcon: 'size-4',
        leadingAvatarSize: '3xs',
        trailingIcon: 'size-4'
      }
    },
    button: {
      slots: {
        base: 'font-bold rounded-3xl'
      },
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: 'text-neutral-800'
        }
        /*         {
          color: 'neutral',
          variant: 'ghost',
          class: 'text-primary dark:text-inverted'
        } */
      ]
    },
    card: {
      slots: {
        root: 'rounded-3xl'
      }
    },
    separator: {
      variants: {
        neutral: {
          border: 'border-neutral-900/30 dark:border-neutral-100/30'
        }
      }
    },
    checkbox: {
      slots: {
        base: 'rounded-3xl ring-neutral-500'
      }
    },
    drawer: {
      slots: {
        overlay: 'bg-elevated/60',
        content: 'rounded-t-3xl shadow-2xl'
      }
    },
    dropdownMenu: {
      slots: {
        content: 'rounded-3xl shadow-2xl'
      }
    },
    input: {
      slots: {
        base: 'rounded-3xl'
      }
    },
    inputMenu: {
      slots: {
        base: 'rounded-3xl',
        tagsItem:
          'rounded-3xl bg-primary dark:text-inverted font-semibold ring-none',
        tagsItemDelete: 'text-inverted'
      }
    },
    link: {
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
        }
      ]
    },
    modal: {
      slots: {
        overlay: 'bg-elevated/20'
      },
      variants: {
        fullscreen: {
          false: {
            content: 'rounded-3xl shadow-2xl'
          }
        }
      }
    },
    pageCard: {
      slots: {
        root: 'rounded-3xl'
      }
    },
    select: {
      slots: {
        base: 'rounded-3xl'
      }
    },
    selectMenu: {
      slots: {
        base: 'rounded-3xl',
        tagsItem:
          'rounded-3xl bg-primary dark:text-inverted font-semibold ring-none',
        tagsItemDelete: 'text-inverted'
      }
    },
    textarea: {
      slots: {
        base: 'rounded-3xl'
      }
    }
  }
})
