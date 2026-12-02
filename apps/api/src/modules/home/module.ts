import { Module } from '@nestjs/common';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';

/** Module « Accueil » (noyau) : assemble les blocs que les modules actifs déclarent. */
@Module({ controllers: [HomeController], providers: [HomeService] })
export default class HomeModule {}
