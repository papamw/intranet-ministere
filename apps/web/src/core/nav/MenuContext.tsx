import { createContext, useContext } from 'react';

/** Permet à une page (Administration) de faire recharger le menu après avoir activé ou désactivé un module. */
export const MenuContext = createContext<{ reload(): void }>({ reload() {} });
export const useReloadMenu = () => useContext(MenuContext).reload;
