// GraphQL documents for the Zvuk API. Kept in one module so API drift is
// fixed in one place and the client only handles transport, caching and errors.

export const TRACK_FIELDS = 'id title duration artists { id title } release { id title image { src } }';

export const COLLECTION_TRACKS = `query{collection{tracks(orderBy:dateAdded,orderDirection:desc){id}}}`;
export const COLLECTION_PLAYLISTS = `query{collection{playlists{id}}}`;

export const GET_TRACKS = `query($ids:[ID!]!){getTracks(ids:$ids){${TRACK_FIELDS}}}`;
export const GET_PLAYLISTS = `query($ids:[ID!]!){getPlaylists(ids:$ids){id title userId image{src}}}`;
export const PLAYLIST_TRACKS = `query($id:ID!,$limit:Int,$offset:Int){playlistTracks(id:$id,limit:$limit,offset:$offset){${TRACK_FIELDS}}}`;
export const RELEASE_TRACKS = `query($ids:[ID!]!){getReleases(ids:$ids){tracks{${TRACK_FIELDS}}}}`;
export const ARTIST_TRACKS = `query($ids:[ID!]!,$offset:Int,$limit:Int){getArtists(ids:$ids){popularTracks(offset:$offset,limit:$limit){${TRACK_FIELDS}}}}`;
export const LISTENING_HISTORY = `query{listeningHistory(limit:200,offset:0){lastListeningDttm mediaContent{... on Track{id}}}}`;
export const MEDIA_STREAMS = `query($ids:[ID!]!){mediaContents(ids:$ids){... on Track{stream{high mid flac}}}}`;

// Personal wave: contentInput carries the previous track's feedback, options
// carry mood/genre/language, waveSrc selects the recommender source.
export const PERSONAL_WAVE = `query($contentInput:PersonalWaveContentInput,$first:PositiveInt!,$options:PersonalWaveOptions,$waveSrc:MagicSource){personalWaveContent(contentInput:$contentInput,first:$first,options:$options,waveSrc:$waveSrc){... on Track{${TRACK_FIELDS}}}}`;

// Entity radio (track/artist/release/playlist) with a numeric cursor.
export const RECOMMENDER_RADIO = `query($id:ID!,$type:RecommenderRadioEntityType!,$first:NonNegativeInt!,$cursor:NonNegativeInt){recommenderRadio(onEntity:{id:$id,type:$type},first:$first,cursor:$cursor){cursor tracks{${TRACK_FIELDS}}}}`;

// Mutations are never retried: adding an item twice is not harmless.
export const COLLECTION_ADD = `mutation($id:ID!,$type:CollectionItemType!){collection{addItem(id:$id,type:$type)}}`;
export const COLLECTION_REMOVE = `mutation($id:ID!,$type:CollectionItemType!){collection{removeItem(id:$id,type:$type)}}`;

/** One searchable section: GraphQL field, cursor variable and item fields. */
export const SEARCH_KINDS = [
  { kind: 'track', varName: 'tc', field: 'tracks', itemFields: TRACK_FIELDS },
  { kind: 'artist', varName: 'ac', field: 'artists', itemFields: 'id title image { src }' },
  { kind: 'album', varName: 'rc', field: 'releases', itemFields: 'id title image { src }' },
  { kind: 'playlist', varName: 'pc', field: 'playlists', itemFields: 'id title image { src }' },
];

/**
 * Builds the search document for the active sections. GraphQL rejects unused
 * variable declarations, so cursors are only declared for active sections.
 * @param {Array<{ varName: string, field: string, itemFields: string }>} active
 * @returns {string}
 */
export function buildSearchQuery(active) {
  let args = '';
  let body = '';
  for (const k of active) {
    args += `,$${k.varName}:Cursor`;
    body += `${k.field}(limit:$limit,cursor:$${k.varName}){page{next cursor} items{${k.itemFields}}}`;
  }
  return `query($q:String,$limit:Int${args}){search(query:$q){${body}}}`;
}
