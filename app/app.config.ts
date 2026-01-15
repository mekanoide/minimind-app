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
      variants: {
        outline: {
          class: 'bg-transparent'
        }
      },
      compoundVariants: [
        {
          color: 'primary',
          variant: 'solid',
          class: 'text-inverted'
        },
        {
          color: 'neutral',
          variant: 'outline',
          class: 'bg-transparent'
        }
      ]
    },
    card: {
      slots: {
        root: 'rounded-3xl'
      }
    },
    slideover: {
      slots: {
        overlay: 'bg-neutral-200/20 dark: bg-neutral-900/20',
        content:
          'rounded-3xl shadow-md p-4 bg-neutral-100/80 dark:bg-neutral-800/80 backdrop-blur-lg'
      },
      variants: {
        side: {
          left: {
            content: 'left-2 top-2 bottom-2 origin-left max-w-[80%]'
          },
          right: {
            content: 'right-2 top-2 bottom-2 origin-right max-w-[80%]'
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
        base: 'rounded-3xl bg-transparent'
      }
    },
    inputMenu: {
      slots: {
        base: 'rounded-3xl',
        tagsItem:
          'rounded-3xl bg-primary text-inverted font-semibold ring-none',
        tagsItemDelete: 'text-inverted'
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
        overlay: 'bg-neutral-200/20 dark: bg-neutral-900/20',
        content:
          'rounded-3xl shadow-md p-4 bg-neutral-100/60 dark:bg-neutral-800/60 backdrop-blur-lg'
      },
      variants: {
        fullscreen: {
          false: {
            content: 'rounded-3xl shadow-md'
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
        tagsItem: 'rounded-3xl bg-primary dark:text-inverted font-semibold',
        tagsItemDelete: 'text-inverted'
      }
    },
    textarea: {
      slots: {
        base: 'rounded-3xl bg-transparent border border-neutral-900/20 dark:border-neutral-200/20'
      }
    },
    tabs: {
      slots: {
        root: 'rounded-3xl'
      },
      variant: {
        pill: {
          list: 'bg-elevated rounded-3xl',
          trigger: 'grow',
          indicator: 'rounded-3xl shadow-xs'
        }
      }
    }
  }
})
