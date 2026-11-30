import { Routes } from '@angular/router';
import { TabsPage } from './paginas/tabs/tabs.page';

export const routes: Routes = [
  {
    path: '',
    component: TabsPage,
    children: [
      { path: 'mapa', loadComponent: () => import('./paginas/mapa/mapa.page').then(m => m.MapaPage) },
      { path: 'parada', loadComponent: () => import('./paginas/parada/parada.page').then(m => m.ParadaPage) },
      { path: 'favoritos', loadComponent: () => import('./paginas/favoritos/favoritos.page').then(m => m.FavoritosPage) },
      { path: 'buscar', loadComponent: () => import('./paginas/buscar/buscar.page').then(m => m.BuscarPage) },
      { path: 'ajustes', loadComponent: () => import('./paginas/ajustes/ajustes.page').then(m => m.AjustesPage) },
      { path: '', redirectTo: 'mapa', pathMatch: 'full' },
    ],
  },
  { path: '**', redirectTo: '' },
];
