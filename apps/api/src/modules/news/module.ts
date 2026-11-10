import { Module } from '@nestjs/common';
import { CategoriesController, EventsController, NewsController } from './news.controller.js';
import { AttachmentsService } from './attachments.service.js';
import { CategoriesService } from './categories.service.js';
import { EventsService } from './events.service.js';
import { NewsService } from './news.service.js';
import { NewsSearch } from './search.provider.js';

/** Module « Actualités et annonces » (phase 2). Ne dépend que du noyau. */
@Module({
  // `news/categories` et `news/events` avant `news/:id`.
  controllers: [CategoriesController, EventsController, NewsController],
  providers: [NewsService, CategoriesService, EventsService, AttachmentsService, NewsSearch],
  exports: [NewsService, EventsService],
})
export default class NewsModule {}
